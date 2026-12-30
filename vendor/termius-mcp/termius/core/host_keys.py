"""Verify the negotiated key before Paramiko sends credentials."""
import base64
import hashlib
import hmac
import json
import os
import secrets
import socket
import tempfile
import time

from filelock import FileLock
import paramiko

from .ssh_control import check_cancel


def known_hosts_path():
    return os.environ.get('TERMIUS_KNOWN_HOSTS') or os.path.expanduser(
        os.path.join('~', '.termius', 'known_hosts')
    )


def fingerprint(key):
    digest = hashlib.sha256(key.asbytes()).digest()
    return '{} SHA256:{}'.format(key.get_name(), base64.b64encode(digest).decode().rstrip('='))


def saved_keys(path, host):
    if not os.path.exists(path):
        return []
    keys = paramiko.HostKeys(path).lookup(host)
    return sorted(fingerprint(key) for key in keys.values()) if keys else []


def update_keys(path, host, expected, key=None):
    """Compare again under a cross-process file lock, never while awaiting UI."""
    directory = os.path.dirname(os.path.abspath(path))
    os.makedirs(directory, mode=0o700, exist_ok=True)
    with FileLock(path + '.lock', timeout=2, mode=0o600):
        current = saved_keys(path, host)
        if key is not None and fingerprint(key) in current:
            return
        if current != expected:
            raise paramiko.SSHException('Saved SSH host key changed during verification')
        lines = []
        if os.path.exists(path):
            with open(path, encoding='utf-8') as source:
                for line in source:
                    fields = line.split(None, 1)
                    if len(fields) == 2 and host in fields[0].split(','):
                        aliases = [name for name in fields[0].split(',') if name != host]
                        if aliases:
                            lines.append(','.join(aliases) + ' ' + fields[1])
                    else:
                        lines.append(line)
        if key is not None:
            if not host or ',' in host or any(c.isspace() for c in host):
                raise paramiko.SSHException('Invalid SSH host address')
            lines.append('{} {} {}\n'.format(host, key.get_name(), key.get_base64()))
        fd, tmp = tempfile.mkstemp(dir=directory)
        try:
            with os.fdopen(fd, 'w', encoding='utf-8') as output:
                output.writelines(line.rstrip('\n') + '\n' for line in lines)
            if saved_keys(tmp, host) != ([fingerprint(key)] if key else []):
                raise paramiko.SSHException('Cannot safely update this known_hosts entry')
            os.replace(tmp, path)
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)


def _ask(details, cancel, deadline):
    endpoint = os.environ.get('TERMIUS_KEY_PROMPT')
    if not endpoint:
        return 'deny'
    port, secret = endpoint.split(':', 1)
    body = json.dumps(dict(details, nonce=secrets.token_hex(16))).encode()

    def sign(data):
        return hmac.digest(secret.encode(), data, 'sha256').hex().encode()

    end = time.monotonic() + min(110, deadline.remaining() if deadline else 110)
    if end <= time.monotonic():
        return 'deny'
    with socket.create_connection(('127.0.0.1', int(port)), timeout=1) as channel:
        channel.sendall(sign(body) + b' ' + body + b'\n')
        channel.settimeout(0.2)
        reply = b''
        while time.monotonic() < end and len(reply) < 100:
            check_cancel(cancel)
            try:
                chunk = channel.recv(100)
            except socket.timeout:
                continue
            if not chunk:
                break
            reply += chunk
            if reply.endswith(b'\n'):
                for choice in (b'once', b'replace'):
                    prefix = choice + b':'
                    if hmac.compare_digest(reply, prefix + sign(prefix + body) + b'\n'):
                        return choice.decode()
                break
    return 'deny'


class TrustOnFirstUsePolicy(paramiko.MissingHostKeyPolicy):
    def __init__(self, path, label='', jump=False, cancel=None, deadline=None):
        self.path = path
        self.label = label
        self.jump = jump
        self.cancel = cancel
        self.deadline = deadline

    def missing_host_key(self, client, hostname, key):
        # The client's key cache stays empty so a mismatch reaches this hook
        # on the original connection, before authentication, without a retry.
        old = saved_keys(self.path, hostname)
        current = fingerprint(key)
        client.host_fingerprint = current
        if current in old:
            return
        if old:
            choice = _ask({
                'label': self.label, 'host': hostname, 'jump': self.jump,
                'previous': ', '.join(old), 'current': current,
            }, self.cancel, self.deadline)
            check_cancel(self.cancel)
            if self.deadline and self.deadline.expired():
                raise paramiko.SSHException('SSH host key confirmation timed out')
            if choice == 'once' and saved_keys(self.path, hostname) == old:
                return
            if choice != 'replace':
                raise paramiko.SSHException(
                    'SSH host key changed for {}. Connection refused. Verify the '
                    'fingerprint in /termius before retrying.'.format(hostname)
                )
        update_keys(self.path, hostname, old, key)
