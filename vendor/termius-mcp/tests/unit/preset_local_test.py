# -*- coding: utf-8 -*-
"""pi-preset local changes: redaction, pinned host keys, JSON login, snippets."""
import base64
import io
import json
import os
import tempfile
import unittest
from unittest.mock import patch

import paramiko

from termius.core.models.terminal import Host, Identity, Snippet, SshConfig, SshKey
from termius.core.ssh_exec import TrustOnFirstUsePolicy, known_hosts_path
from termius.json_login import handle, main as login_json_main
from termius.mcp.tools import call_tool
from termius.redact import (
    REDACTED, contains_marker, redact_around_cuts, redact_base64, redact_edges,
    redact_payload, redact_text,
)
from termius.runtime import Runtime

PEM = (
    '-----BEGIN OPENSSH PRIVATE KEY-----\n'
    'b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZW\n'
    '-----END OPENSSH PRIVATE KEY-----'
)


class RedactTest(unittest.TestCase):
    def test_secrets_and_key_blocks_are_replaced(self):
        text = 'pw=Sup3rSecret!\n{}\nok'.format(PEM)
        out = redact_text(text, ['Sup3rSecret!'])
        self.assertNotIn('Sup3rSecret!', out)
        self.assertNotIn('BEGIN OPENSSH', out)
        self.assertEqual(out.count(REDACTED), 1)
        self.assertIn('[redacted:private key]', out)

    def test_labelled_markers(self):
        out = redact_text('a=hunter22', [('hunter22', '[redacted:password of identity "db"]')])
        self.assertEqual(out, 'a=[redacted:password of identity "db"]')

    def test_edges_of_a_slice(self):
        secrets = [('Sup3rSecret!', '[redacted:x]')]
        self.assertEqual(redact_edges('pw=Sup3r', secrets, start=False), 'pw=[redacted:x]')
        self.assertEqual(redact_edges('Secret!\nnext', secrets, end=False), '[redacted:x]\nnext')
        # Too short a piece, or not a piece at all, stays.
        self.assertEqual(redact_edges('pw=Sup', secrets), 'pw=Sup')
        self.assertEqual(redact_edges('pw=Sup3x', secrets), 'pw=Sup3x')

    def test_around_cuts(self):
        secrets = [('Sup3rSecret!', '[redacted:x]')]
        text = 'head Sup3r\n...[42 bytes cut]...\nret! tail'
        out = redact_around_cuts(text, secrets)
        self.assertNotIn('Sup3r', out)
        self.assertNotIn('ret!', out)
        self.assertTrue(out.startswith('head [redacted:x]'))

    def test_base64_content_in_other_encodings(self):
        secrets = [('Sup3rSecret!', '[redacted:x]'), ('\u5bc6\u7801abc', '[redacted:y]')]
        for raw in (
            b'\x00bin Sup3rSecret! end',
            'pw=\u5bc6\u7801abc'.encode('gbk'),
            'pw=Sup3rSecret!'.encode('utf-16-le'),
        ):
            out = base64.b64decode(redact_base64(base64.b64encode(raw).decode(), secrets))
            self.assertNotIn(b'Sup3r', out)
            self.assertNotIn('\u5bc6\u7801abc'.encode('gbk'), out)
            self.assertIn(b'[redacted:', out)

    def test_markers_are_recognised(self):
        for text in ('[redacted]', 'x [redacted:password of identity "web"] y', '[REDACTED:github-pat-1]'):
            self.assertTrue(contains_marker(text), text)
            self.assertTrue(contains_marker(text.encode()), text)
        self.assertFalse(contains_marker('nothing redacted here [x]'))

    def test_payload_is_walked_recursively(self):
        data = {'stdout': 'x hunter22 y', 'nested': [{'v': 'hunter22'}], 'n': 3}
        self.assertEqual(
            redact_payload(data, ['hunter22']),
            {'stdout': 'x [redacted] y', 'nested': [{'v': '[redacted]'}], 'n': 3},
        )


class ToolHardeningTest(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.runtime = Runtime(directory_path=self.tmpdir.name)
        self.runtime.config.set('User', 'username', 'you@example.com')
        self.runtime.config.set('User', 'apikey', 'token')
        self.runtime.config.set('User', 'salt', 'c2FsdA==')
        self.runtime.config.set('User', 'hmac_salt', 'aG1hYw==')
        self.runtime.config.write()
        with self.runtime.storage:
            key = self.runtime.storage.save(
                SshKey(label='deploy', private_key=PEM, passphrase='keypass99')
            )
            identity = self.runtime.storage.save(Identity(
                label='web', username='root', password='Sup3rSecret!',
                ssh_key=key.id, is_visible=True,
            ))
            config = self.runtime.storage.save(SshConfig(port=22, identity=identity.id))
            self.host = self.runtime.storage.save(
                Host(label='web', address='10.0.0.1', ssh_config=config.id)
            )
            self.runtime.storage.save(Snippet(label='deploy', script='TOKEN=abc123456 ./deploy'))

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_exec_output_is_redacted(self):
        fake = {
            'host': 'web', 'address': '10.0.0.1', 'username': 'root',
            'command': 'cat secrets', 'exit_code': 0, 'truncated': False,
            'stdout': 'password=Sup3rSecret! pass=keypass99\n' + PEM,
            'stderr': '',
        }
        # The fixture key is not a parseable key; credentials are resolved
        # before the (mocked) SSH call, so skip parsing it.
        with patch('termius.mcp.tools.ensure_fresh', return_value={}), \
                patch('termius.core.ssh_exec._load_pkey', return_value=None), \
                patch('termius.mcp.tools.run_host_command', return_value=dict(fake)):
            data, _ = call_tool(self.runtime, 'exec', {'name': 'web', 'command': 'cat secrets'})
        self.assertNotIn('Sup3rSecret!', json.dumps(data))
        self.assertNotIn('keypass99', data['stdout'])
        self.assertNotIn('PRIVATE KEY', data['stdout'])
        self.assertIn('[redacted:password of identity "web"]', data['stdout'])
        self.assertIn('[redacted:passphrase of key "deploy"]', data['stdout'])

    def _files(self, arguments, fake):
        with patch('termius.mcp.tools.ensure_fresh', return_value={}), \
                patch('termius.core.ssh_exec._load_pkey', return_value=None), \
                patch('termius.mcp.tools.run_file_action', return_value=dict(fake)) as run:
            data, _ = call_tool(self.runtime, 'files', dict(arguments, name='web'))
        return data, run

    def test_base64_read_is_redacted(self):
        raw = 'pw=Sup3rSecret!\n'.encode('utf-16-le')
        data, _ = self._files({'action': 'read', 'path': 'a.conf'}, {
            'action': 'read', 'path': '/a.conf', 'encoding': 'base64',
            'content': base64.b64encode(raw).decode(), 'size': len(raw),
            'offset': 0, 'file_size': len(raw), 'truncated': False,
        })
        decoded = base64.b64decode(data['content'])
        self.assertNotIn('Sup3rSecret!'.encode('utf-16-le'), decoded)
        self.assertIn(b'[redacted:password of identity "web"]', decoded)

    def test_partial_read_edges_are_redacted(self):
        data, _ = self._files({'action': 'read', 'path': 'a.conf', 'length': 10}, {
            'action': 'read', 'path': '/a.conf', 'encoding': 'utf-8',
            'content': 'pw=Sup3rSe', 'size': 10, 'offset': 0,
            'file_size': 40, 'truncated': True, 'next_offset': 10,
        })
        self.assertEqual(data['content'], 'pw=[redacted:password of identity "web"]')

    def test_exec_cut_edges_are_redacted(self):
        fake = {
            'host': 'web', 'command': 'cat log', 'exit_code': 0, 'stderr': '',
            'truncated': True,
            'stdout': 'a Sup3rS\n...[9 characters of stdout cut]...\necret! b',
        }
        with patch('termius.mcp.tools.ensure_fresh', return_value={}), \
                patch('termius.core.ssh_exec._load_pkey', return_value=None), \
                patch('termius.mcp.tools.run_host_command', return_value=dict(fake)):
            data, _ = call_tool(self.runtime, 'exec', {'name': 'web', 'command': 'cat log'})
        self.assertNotIn('Sup3rS', data['stdout'])
        self.assertNotIn('ecret!', data['stdout'])

    def test_markers_are_never_sent_to_a_host(self):
        from termius.mcp.tools import ToolError
        tmp = tempfile.NamedTemporaryFile('wb', delete=False)
        tmp.write(b'x' * (1024 * 1024 - 5) + b'pw=[redacted:password of identity "web"]\n')
        tmp.close()
        self.addCleanup(os.unlink, tmp.name)
        calls = [
            ('exec', {'command': "sed -i 's/x/[redacted]/' a.conf"}),
            ('files', {'action': 'write', 'path': 'a.conf', 'content': 'pw=[redacted:password of identity "web"]'}),
            ('files', {'action': 'write', 'path': 'a.conf', 'encoding': 'base64',
                       'content': base64.b64encode(b'pw=[REDACTED:github-pat-1]').decode()}),
            ('files', {'action': 'put', 'path': 'a.conf', 'local_path': tmp.name}),
        ]
        with patch('termius.mcp.tools.ensure_fresh', return_value={}), \
                patch('termius.mcp.tools.run_host_command') as run_exec, \
                patch('termius.mcp.tools.run_file_action') as run_files:
            for tool, arguments in calls:
                with self.assertRaises(ToolError) as caught:
                    call_tool(self.runtime, tool, dict(arguments, name='web'))
                self.assertEqual(caught.exception.code, 'redacted_content', arguments)
        run_exec.assert_not_called()
        run_files.assert_not_called()

    def test_snippets_list_labels_only(self):
        with patch('termius.mcp.tools.ensure_fresh', return_value={}):
            data, _ = call_tool(self.runtime, 'inventory', {'kind': 'snippets'})
        self.assertEqual(list(data['items'][0].keys()), ['id', 'label'])

    def test_sync_takes_no_password(self):
        from termius.mcp.tools import TOOLS
        sync = [tool for tool in TOOLS if tool['name'] == 'sync'][0]
        self.assertEqual(sync['inputSchema']['properties'], {})
        for tool in TOOLS:
            self.assertNotIn('password', tool['inputSchema']['properties'], tool['name'])


class HostKeyPinningTest(unittest.TestCase):
    def test_first_key_is_pinned_and_saved(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, 'sub', 'known_hosts')
            client = paramiko.SSHClient()
            key = paramiko.RSAKey.generate(1024)
            TrustOnFirstUsePolicy(path).missing_host_key(client, '[10.0.0.1]:2222', key)
            pinned = paramiko.HostKeys(path)
            self.assertEqual(pinned.lookup('[10.0.0.1]:2222')['ssh-rsa'], key)
            self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)

    def test_path_can_be_overridden(self):
        with patch.dict(os.environ, {'TERMIUS_KNOWN_HOSTS': '/x/kh'}):
            self.assertEqual(known_hosts_path(), '/x/kh')

    def test_connect_never_auto_adds(self):
        from termius.core import ssh_exec
        with open(ssh_exec.__file__) as source:
            self.assertNotIn('AutoAddPolicy()', source.read())


class JsonLoginTest(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.factory = lambda **kwargs: Runtime(directory_path=self.tmpdir.name, **kwargs)

    @patch('termius.keychain.use_keyring', return_value=False)
    def test_storage_consent_is_explicit_and_persistent(self, _probe):
        status = {'action': 'status'}
        self.assertIsNone(handle(status, self.factory)['backend'])
        for value in (False, 'true', 1):
            result = handle({'action': 'storage', 'allow_file': value}, self.factory)
            self.assertEqual(result['code'], 'file_consent_required')
        self.assertIsNone(handle(status, self.factory)['backend'])
        result = handle({'action': 'storage', 'allow_file': True}, self.factory)
        self.assertEqual(result['backend'], 'file')
        self.assertEqual(handle(status, self.factory)['backend'], 'file')

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_otp_required_is_reported_without_echoing_secrets(self):
        error = ValueError('This account requires otp. Call login again with otp. pw=hunter22')
        with patch('termius.session.login_email', side_effect=error):
            response = handle(
                {'action': 'email', 'username': 'a@b.c', 'password': 'hunter22'},
                self.factory,
            )
        self.assertEqual(response['code'], 'otp_required')
        self.assertNotIn('hunter22', response['error'])

    def test_approval_is_reported(self):
        from termius.core.exceptions import ApiError
        with patch('termius.session.login_email', side_effect=ApiError('This login needs approval in the Termius app.')):
            response = handle({'action': 'email', 'username': 'a', 'password': 'p'}, self.factory)
        self.assertEqual(response['code'], 'approve_required')

    def test_success_pulls_the_inventory_and_status(self):
        with patch('termius.session.login_email', return_value={'username': 'a@b.c', 'vault_remembered': True}), \
                patch('termius.sync.pull', return_value={'ok': True, 'hosts': 7, 'last_synced': '2026-10-10T00:00:00Z'}) as pull:
            response = handle({'action': 'email', 'username': 'a@b.c', 'password': 'p'}, self.factory)
        self.assertEqual(pull.call_args[0][1], 'p')
        self.assertEqual(response, {
            'ok': True, 'username': 'a@b.c', 'vault_remembered': True,
            'synced': True, 'hosts': 7, 'last_synced': '2026-10-10T00:00:00Z',
        })
        status = handle({'action': 'status'}, self.factory)
        self.assertTrue(status['ok'])
        self.assertIn('logged_in', status)

    def test_a_failed_first_pull_does_not_fail_the_sign_in(self):
        with patch('termius.session.login_email', return_value={'username': 'a', 'vault_remembered': True}), \
                patch('termius.sync.pull', side_effect=RuntimeError('network down for p4ss')):
            response = handle({'action': 'email', 'username': 'a', 'password': 'p4ss'}, self.factory)
        self.assertTrue(response['ok'])
        self.assertFalse(response['synced'])
        self.assertIn('network down', response['sync_error'])
        self.assertNotIn('p4ss', response['sync_error'])

    def test_sync_action(self):
        self.assertEqual(handle({'action': 'sync'}, self.factory)['code'], 'not_signed_in')
        runtime = self.factory()
        runtime.config.set('User', 'username', 'a@b.c')
        runtime.config.set('User', 'apikey', 'token')
        runtime.config.write()
        with patch('termius.vault.resolve', return_value=None):
            self.assertEqual(handle({'action': 'sync'}, self.factory)['code'], 'vault_password_required')
        with patch('termius.vault.resolve', return_value='vault'), \
                patch('termius.sync.pull', return_value={'hosts': 3, 'last_synced': 'x'}) as pull:
            response = handle({'action': 'sync'}, self.factory)
        self.assertEqual(response, {'ok': True, 'synced': True, 'hosts': 3, 'last_synced': 'x'})
        self.assertEqual(pull.call_args[0][1], 'vault')
        with patch('termius.vault.resolve', return_value='vault'), \
                patch('termius.sync.pull', side_effect=RuntimeError('boom')):
            self.assertEqual(handle({'action': 'sync'}, self.factory)['code'], 'sync_failed')

    def test_main_reads_stdin_and_writes_one_line(self):
        out = io.StringIO()
        code = login_json_main(io.StringIO('not json'), out, self.factory)
        self.assertEqual(code, 1)
        self.assertEqual(json.loads(out.getvalue())['code'], 'invalid_request')
        self.assertEqual(out.getvalue().count('\n'), 1)


class OtherProcessChangesTest(unittest.TestCase):
    """The long-running server sees sign-in, sync, and sign-out done by login-json."""

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.server = Runtime(directory_path=self.tmpdir.name)

    def tearDown(self):
        self.tmpdir.cleanup()

    def _status(self):
        with patch('termius.vault.is_available', return_value=False):
            data, summary = call_tool(self.server, 'status', {})
        return data, summary

    def test_sign_in_sync_and_sign_out_are_picked_up(self):
        data, summary = self._status()
        self.assertFalse(data['logged_in'])
        self.assertIn('Not signed in', summary)

        other = Runtime(directory_path=self.tmpdir.name)
        other.config.set('User', 'username', 'a@b.c')
        other.config.set('User', 'apikey', 'token')
        other.config.write()
        with other.storage:
            other.storage.save(Host(label='web', address='10.0.0.1'))

        data, summary = self._status()
        self.assertTrue(data['logged_in'])
        self.assertEqual(data['username'], 'a@b.c')
        self.assertEqual(data['hosts'], 1)

        other = Runtime(directory_path=self.tmpdir.name)
        other.config.remove_section('User')
        other.config.write()
        data, _ = self._status()
        self.assertFalse(data['logged_in'])


if __name__ == '__main__':
    unittest.main()
