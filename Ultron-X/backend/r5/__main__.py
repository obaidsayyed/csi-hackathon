import os

import uvicorn

if __name__ == "__main__":
    uvicorn.run(
        "r5.api:app",
        host="127.0.0.1",
        port=int(os.getenv("R5_PORT", "8000")),
        workers=1,
        proxy_headers=False,
        access_log=False,
        limit_concurrency=16,
    )
