"""CLI entry point for `python3 -m osmCities`."""

from __future__ import annotations

import argparse

from .server import run_server


def main() -> None:
    parser = argparse.ArgumentParser(description="osmCities — OpenStreetMap major cities explorer")
    parser.add_argument("--host", default="127.0.0.1", help="Host interface to bind (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8050, help="Port to listen on (default: 8050)")
    parser.add_argument("--no-browser", action="store_true", help="Do not automatically open the web browser")
    args = parser.parse_args()

    run_server(host=args.host, port=args.port, open_browser=not args.no_browser)


if __name__ == "__main__":
    main()
