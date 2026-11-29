FROM python:3.11-slim

# LightGBM requires OpenMP (libgomp1); curl is used for optional dataset download
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Create non-root user (required by Hugging Face Spaces)
RUN useradd -m -u 1000 user
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py backend_analytics.py best_model_pipeline.pkl ./
COPY peaksignal.db* ./
RUN mkdir -p /app/data/processed && chown -R user:user /app

USER user

ENV PYTHONUNBUFFERED=1
ENV PORT=7860

EXPOSE 7860

CMD ["sh", "-c", "if [ ! -f data/processed/hourly_2013_final.csv ] && [ -n \"$DATASET_URL\" ]; then echo 'Downloading dataset...' && curl -fSL \"$DATASET_URL\" -o data/processed/hourly_2013_final.csv; fi && exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-7860}"]
