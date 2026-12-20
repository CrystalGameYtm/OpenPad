"""The Web process stops cleanly (SIGINT/SIGTERM) even with a request in flight (aiohttp InvalidStateError on Ctrl+C)."""
import asyncio
import socket
import unittest

try:
    import aiohttp
    from aiohttp import web
except ImportError:                                           # pragma: no cover
    aiohttp = None


@unittest.skipUnless(aiohttp, "aiohttp is needed")
class Shutdown(unittest.IsolatedAsyncioTestCase):
    async def test_stop_with_an_open_connection(self):
        from gamepad_remapd.web import app as webapp
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]

        class Cfg:
            web_host, web_port = "127.0.0.1", port

        app = web.Application()
        hold = asyncio.Event()

        async def slow(request):
            await hold.wait()
            return web.Response(text="late")

        app.router.add_get("/slow", slow)
        stop = asyncio.Event()
        old = webapp.SHUTDOWN_TIMEOUT_S
        webapp.SHUTDOWN_TIMEOUT_S = 1.0
        try:
            server = asyncio.create_task(webapp._serve(app, Cfg, stop))
            await asyncio.sleep(0.3)
            async with aiohttp.ClientSession() as cs:
                req = asyncio.create_task(cs.get(f"http://127.0.0.1:{port}/slow"))
                await asyncio.sleep(0.2)
                stop.set()
                await asyncio.wait_for(server, 5)            # returns although the request never finished
                req.cancel()
        finally:
            webapp.SHUTDOWN_TIMEOUT_S = old


if __name__ == "__main__":
    unittest.main()
