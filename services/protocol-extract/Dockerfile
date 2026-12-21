# Protocol text extraction service (PyMuPDF), deployed as its own Render web service (see render.yaml).
FROM python:3.13-slim

# One thread for the layout model: the free instance has a fraction of one CPU, and fewer threads keep memory down.
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 OMP_NUM_THREADS=1
WORKDIR /srv
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY app.py convert.py ./
RUN useradd --create-home --uid 10001 extract
USER extract
EXPOSE 8000
CMD ["python", "-I", "app.py"]
