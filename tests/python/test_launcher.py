import os
import socket
import subprocess
import tempfile
import time
import unittest
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def link_path_without(bin_dir, *skipped):
    """Linki do wszystkich programów z PATH poza wymienionymi."""
    for directory in os.environ['PATH'].split(os.pathsep):
        if not os.path.isdir(directory):
            continue
        for entry in os.scandir(directory):
            target = bin_dir / entry.name
            if entry.name in skipped or target.exists():
                continue
            try:
                runnable = entry.is_file() and os.access(entry.path, os.X_OK)
            except PermissionError:  # macOS: /usr/sbin ma pliki, których nie wolno sprawdzić
                continue
            if runnable:
                target.symlink_to(entry.path)


class MacLauncherTest(unittest.TestCase):
    def test_finds_chrome_beta_among_the_applications_and_reopens_its_window(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            bin_dir = tmp / 'bin'
            bin_dir.mkdir()
            link_path_without(bin_dir, 'uname', 'google-chrome-beta')
            (bin_dir / 'uname').write_text('#!/bin/sh\necho Darwin\n')
            (bin_dir / 'uname').chmod(0o755)
            bundle = tmp / 'Applications/Google Chrome Beta.app/Contents/MacOS'
            bundle.mkdir(parents=True)
            chrome = bundle / 'Google Chrome Beta'
            chrome.write_text(f'#!/bin/sh\necho "$1" >> "{tmp}/launches"\nsleep 3\n')
            chrome.chmod(0o755)
            port = free_port()
            env = {
                **os.environ,
                'HOME': str(tmp),
                'PATH': str(bin_dir),
                'SP9AK_PORT': str(port),
                'SP9AK_PIDFILE': str(tmp / 'pid'),
                'SP9AK_DATA': str(tmp / 'data'),
            }
            first = subprocess.Popen([str(ROOT / 'sp9ak.sh')], env=env, stdout=subprocess.DEVNULL)
            try:
                launches = tmp / 'launches'
                for _ in range(100):
                    if launches.exists():
                        break
                    time.sleep(0.1)
                subprocess.run([str(ROOT / 'sp9ak.sh')], env=env, timeout=10, check=True)
                for _ in range(30):
                    if len(launches.read_text().splitlines()) == 2:
                        break
                    time.sleep(0.1)
                self.assertEqual(launches.read_text().splitlines(), [f'--app=http://localhost:{port}/index.html'] * 2)
            finally:
                first.terminate()
                first.wait()


class SecondLaunchTest(unittest.TestCase):
    def test_second_launch_keeps_running_server(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            bin_dir = tmp / 'bin'
            bin_dir.mkdir()
            chrome = bin_dir / 'google-chrome-beta'
            chrome.write_text('#!/bin/sh\nsleep 5\n')
            chrome.chmod(0o755)
            port = free_port()
            env = {
                **os.environ,
                'PATH': f'{bin_dir}:{os.environ["PATH"]}',
                'SP9AK_PORT': str(port),
                'SP9AK_PIDFILE': str(tmp / 'pid'),
                'SP9AK_DATA': str(tmp / 'data'),
            }
            first = subprocess.Popen([str(ROOT / 'sp9ak.sh')], env=env)
            self.addCleanup(first.wait)
            self.addCleanup(first.terminate)
            for _ in range(40):
                if (tmp / 'pid').exists():
                    break
                time.sleep(0.1)
            time.sleep(0.5)
            second = subprocess.run([str(ROOT / 'sp9ak.sh')], env=env, timeout=10)
            self.assertEqual(second.returncode, 0)
            with urllib.request.urlopen(f'http://localhost:{port}/', timeout=3) as r:
                self.assertEqual(r.status, 200)


    def test_terminating_the_launcher_stops_the_server(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            bin_dir = tmp / 'bin'
            bin_dir.mkdir()
            chrome = bin_dir / 'google-chrome-beta'
            chrome.write_text(f'#!/bin/sh\ntouch {tmp}/started\nsleep 30\n')
            chrome.chmod(0o755)
            env = {
                **os.environ,
                'PATH': f'{bin_dir}:{os.environ["PATH"]}',
                'SP9AK_PORT': str(free_port()),
                'SP9AK_PIDFILE': str(tmp / 'pid'),
                'SP9AK_DATA': str(tmp / 'data'),
            }
            launcher = subprocess.Popen([str(ROOT / 'sp9ak.sh')], env=env)
            self.addCleanup(launcher.kill)
            for _ in range(100):
                if (tmp / 'started').exists():  # the launcher has installed its trap by now
                    break
                time.sleep(0.1)
            server_pid = int((tmp / 'pid').read_text())
            launcher.terminate()
            launcher.wait(timeout=10)
            for _ in range(30):
                try:
                    os.kill(server_pid, 0)
                except ProcessLookupError:
                    return
                time.sleep(0.1)
            self.fail('server survived the launcher')

    def test_warning_names_only_the_missing_tool(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            bin_dir = tmp / 'bin'
            bin_dir.mkdir()
            link_path_without(bin_dir, 'wmctrl', 'xdotool', 'google-chrome-beta', 'uname')
            for name, body in (('wmctrl', 'exit 0'), ('google-chrome-beta', 'exit 0'), ('uname', 'echo Linux')):
                (bin_dir / name).write_text(f'#!/bin/sh\n{body}\n')
                (bin_dir / name).chmod(0o755)
            env = {
                **os.environ,
                'PATH': str(bin_dir),
                'SP9AK_PORT': str(free_port()),
                'SP9AK_PIDFILE': str(tmp / 'pid'),
                'SP9AK_DATA': str(tmp / 'data'),
            }
            result = subprocess.run([str(ROOT / 'sp9ak.sh')], env=env, timeout=15,
                                    capture_output=True, text=True)
            self.assertIn('brak xdotool', result.stderr)
            self.assertNotIn('wmctrl', result.stderr)


if __name__ == '__main__':
    unittest.main()
