"""Print the first free local port (used by the launchers). 8000 if none is free."""
import socket

for port in (8000, 8001, 8002, 8003, 8010, 8080):
    s = socket.socket()
    try:
        s.bind(("127.0.0.1", port))
        print(port)
        break
    except OSError:
        pass
    finally:
        s.close()
else:
    print(8000)
