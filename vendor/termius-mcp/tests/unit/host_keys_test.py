import os
from pathlib import Path
import socket
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch

import paramiko

from termius.core import host_keys, ssh_exec
from termius.core.ssh_control import CancelToken, Deadline, SshCancelled


class HostKeysTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = os.path.join(tmp.name, 'known_hosts')
        env = patch.dict(os.environ, {'TERMIUS_KNOWN_HOSTS': self.path, 'TERMIUS_KEY_PROMPT': ''})
        env.start()
        self.addCleanup(env.stop)
        self.host = '[gateway]:2222'
        self.old = paramiko.RSAKey.generate(1024)
        self.new = paramiko.ECDSAKey.generate()
        host_keys.update_keys(self.path, self.host, [], self.old)
        host_keys.update_keys(self.path, 'gateway', [], self.old)

    def test_change_without_ui_is_refused_and_cancel_never_saves(self):
        cancel = CancelToken()
        policy = host_keys.TrustOnFirstUsePolicy(self.path, cancel=cancel)
        client = paramiko.SSHClient()
        with self.assertRaisesRegex(paramiko.SSHException, 'key changed'):
            policy.missing_host_key(client, self.host, self.new)
        with patch.object(host_keys, '_ask', return_value='replace'):
            cancel.cancel()
            with self.assertRaises(SshCancelled):
                policy.missing_host_key(client, self.host, self.new)
        self.assertEqual(host_keys.saved_keys(self.path, self.host), [host_keys.fingerprint(self.old)])

    def test_stale_confirmation_cannot_overwrite_another_session(self):
        before = host_keys.saved_keys(self.path, self.host)
        host_keys.update_keys(self.path, self.host, before, self.new)
        with self.assertRaises(paramiko.SSHException):
            host_keys.update_keys(self.path, self.host, before)
        self.assertEqual(host_keys.saved_keys(self.path, self.host), [host_keys.fingerprint(self.new)])

    def test_python_and_pi_agree_on_the_signed_decision(self):
        script = """
            import {hostKeyPrompt} from './src/termius/host-keys.ts';
            const bridge = await hostKeyPrompt({mode: 'tui', hasUI: true},
                async (title, items) => title.includes('[gateway]:2222') ? items[2] : items[0]);
            console.log(bridge.env.TERMIUS_KEY_PROMPT);
            process.stdin.resume();
            process.stdin.once('end', () => bridge.close());
        """
        with subprocess.Popen(
            ['node', '--experimental-strip-types', '--input-type=module', '-e', script],
            cwd=Path(__file__).resolve().parents[4],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
        ) as child:
            try:
                os.environ['TERMIUS_KEY_PROMPT'] = child.stdout.readline().strip()
                policy = host_keys.TrustOnFirstUsePolicy(self.path, 'gateway', deadline=Deadline(3))
                policy.missing_host_key(paramiko.SSHClient(), self.host, self.new)
                self.assertEqual(host_keys.saved_keys(self.path, self.host), [host_keys.fingerprint(self.new)])
            finally:
                child.communicate(timeout=5)

    def test_approval_is_before_auth_on_the_same_transport(self):
        authenticated = []

        class Server(paramiko.ServerInterface):
            def check_auth_password(self, username, password):
                authenticated.append(username)
                return paramiko.AUTH_SUCCESSFUL

        target = ssh_exec.SshTarget('bastion', 'gateway', 2222, 'jump', 'fixture', None)
        for choice in ('deny', 'once', 'replace', 'unchanged'):
            authenticated.clear()
            left, right = socket.socketpair()
            with left, right, paramiko.Transport(right) as server:
                self.addCleanup(server.join, 2)
                server.add_server_key(self.new)
                server.start_server(event=threading.Event(), server=Server())

                def decide(details, cancel, deadline):
                    self.assertFalse(authenticated)
                    self.assertEqual(details['host'], self.host)
                    self.assertTrue(details['jump'])
                    self.assertEqual(details['previous'], host_keys.fingerprint(self.old))
                    self.assertEqual(details['current'], host_keys.fingerprint(self.new))
                    return choice

                with patch.object(host_keys, '_ask', side_effect=decide) as ask:
                    if choice == 'deny':
                        with self.assertRaisesRegex(ssh_exec.SshExecError, 'key changed'):
                            ssh_exec._connect_single(target, 3, left, 'jump host ', None, None)
                        self.assertFalse(authenticated)
                    else:
                        client = ssh_exec._connect_single(target, 3, left, 'jump host ', None, None)
                        client.close()
                        self.assertEqual(authenticated, ['jump'])
                    self.assertEqual(ask.call_count, int(choice != 'unchanged'))
            expected = self.old if choice in ('deny', 'once') else self.new
            self.assertEqual(host_keys.saved_keys(self.path, self.host), [host_keys.fingerprint(expected)])
            self.assertEqual(host_keys.saved_keys(self.path, 'gateway'), [host_keys.fingerprint(self.old)])
