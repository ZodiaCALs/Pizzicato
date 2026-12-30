"""Plays GitHub for the test: says which version is the newest one, and hands out its APK in parts."""
import hashlib
import json
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from time import sleep

PORT = 8090
HERE = f'http://10.0.2.2:{PORT}'  # this computer, as an emulator sees it


class Releases:
    def __init__(self, path, version):
        self.offer(path, version)
        self.is_building = False  # the release is there, and its APK is not yet
        self.damaged = False  # one byte in the middle is another one
        self.breaks_off = 0  # so many answers end too early
        self.takes = 0  # so many seconds until an answer begins
        self.asked = 0  # for the newest version
        self.sent = 0  # so many bytes of the APK, in answers that did not end too early
        releases = self

        class Answer(BaseHTTPRequestHandler):
            protocol_version = 'HTTP/1.1'

            def do_GET(self):
                if self.path == '/latest':
                    releases.asked += 1
                    self.send(200, releases.latest(), 'application/json')
                else:
                    first, last = map(int, re.match(r'bytes=(\d+)-(\d+)$', self.headers['Range']).groups())
                    sleep(releases.takes)
                    self.send(206, releases.part(first, last), 'application/vnd.android.package-archive')

            def send(self, status, body, kind):
                self.send_response(status)
                self.send_header('Content-Type', kind)
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                if status == 206 and releases.breaks_off:
                    releases.breaks_off -= 1
                    body = body[:len(body) // 3]
                    self.close_connection = True
                elif status == 206:
                    releases.sent += len(body)
                self.wfile.write(body)

            def log_message(self, *_):
                pass

        self.server = ThreadingHTTPServer(('0.0.0.0', PORT), Answer)
        Thread(target=self.server.serve_forever, daemon=True).start()

    def offer(self, path, version):
        with open(path, 'rb') as file:
            self.apk = file.read()
        self.version = version

    def latest(self):
        name = f'pizzicato-{self.version}.apk'
        apk = {'name': name, 'size': len(self.apk), 'browser_download_url': f'{HERE}/{name}',
               'digest': f'sha256:{hashlib.sha256(self.apk).hexdigest()}'}
        return json.dumps({
            'tag_name': f'v{self.version}',
            'html_url': f'{HERE}/page',
            'body': '**New**\n\n- **Colors**: the app has more of them.\n\n**Install it**\n\nOpen the file on the phone.',
            'assets': [] if self.is_building else [apk],
        }).encode()

    def part(self, first, last):
        part = bytearray(self.apk[first:last + 1])
        middle = len(self.apk) // 2 - first
        if self.damaged and 0 <= middle < len(part):
            part[middle] ^= 1
        return bytes(part)

    def close(self):
        self.server.shutdown()
        self.server.server_close()
