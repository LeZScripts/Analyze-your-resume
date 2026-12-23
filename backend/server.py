"""Serve the React build and FastAPI on a single origin inside Docker."""
from pathlib import Path
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from main import app as api

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/api", api)
app.mount("/", StaticFiles(directory=Path(__file__).parent / "dist", html=True))
