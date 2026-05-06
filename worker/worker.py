#!/usr/bin/env python3
"""
AI Task Platform - Python Worker Service
Processes tasks from Redis queue and updates MongoDB.
"""

import json
import logging
import os
import signal
import sys
import time
from datetime import datetime, timezone

import redis
from dotenv import load_dotenv
from pymongo import MongoClient
from pymongo.errors import ConnectionFailure

load_dotenv()

# ── Logging ────────────────────────────────────────────────────────
logging.basicConfig(
    level=getattr(logging, os.getenv("LOG_LEVEL", "INFO").upper()),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
logger = logging.getLogger("worker")

# ── Config ─────────────────────────────────────────────────────────
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379")
MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017/ai-task-platform")
QUEUE_KEY = "task_queue"
WORKER_ID = os.getenv("HOSTNAME", "worker-unknown")
POLL_INTERVAL = int(os.getenv("POLL_INTERVAL", "2"))  # seconds


# ── Operations ─────────────────────────────────────────────────────
def process_operation(operation: str, input_text: str) -> tuple[str, list[dict]]:
    """Process a task operation and return (result, log_entries)."""
    logs = []

    def log(level: str, msg: str):
        logs.append({"timestamp": datetime.now(timezone.utc).isoformat(), "level": level, "message": msg})
        logger.info(f"[{level.upper()}] {msg}")

    log("info", f"Starting operation: {operation}")
    log("info", f"Input length: {len(input_text)} characters")

    if operation == "uppercase":
        result = input_text.upper()
        log("info", f"Converted to uppercase. Output length: {len(result)}")

    elif operation == "lowercase":
        result = input_text.lower()
        log("info", f"Converted to lowercase. Output length: {len(result)}")

    elif operation == "reverse":
        result = input_text[::-1]
        log("info", f"Reversed string. Output length: {len(result)}")

    elif operation == "word_count":
        words = input_text.split()
        word_count = len(words)
        char_count = len(input_text)
        char_no_spaces = len(input_text.replace(" ", ""))
        sentences = len([s for s in input_text.split('.') if s.strip()])
        result = json.dumps({
            "word_count": word_count,
            "character_count": char_count,
            "character_count_no_spaces": char_no_spaces,
            "sentence_count": sentences,
            "unique_words": len(set(w.lower() for w in words)),
        })
        log("info", f"Word count analysis complete. Words: {word_count}")

    else:
        raise ValueError(f"Unknown operation: {operation}")

    log("info", "Operation completed successfully.")
    return result, logs


# ── Worker ─────────────────────────────────────────────────────────
class TaskWorker:
    def __init__(self):
        self.redis_client = None
        self.mongo_client = None
        self.db = None
        self.running = True

        signal.signal(signal.SIGTERM, self._shutdown)
        signal.signal(signal.SIGINT, self._shutdown)

    def _shutdown(self, signum, frame):
        logger.info(f"Worker {WORKER_ID} shutting down...")
        self.running = False

    def connect(self):
        """Connect to Redis and MongoDB with retry logic."""
        # Redis
        for attempt in range(1, 6):
            try:
                self.redis_client = redis.from_url(
                    REDIS_URL,
                    decode_responses=True,
                    socket_connect_timeout=5,
                    retry_on_timeout=True,
                )
                self.redis_client.ping()
                logger.info("Redis connected")
                break
            except Exception as e:
                logger.warning(f"Redis connection attempt {attempt}/5 failed: {e}")
                if attempt == 5:
                    raise
                time.sleep(attempt * 2)

        # MongoDB
        for attempt in range(1, 6):
            try:
                self.mongo_client = MongoClient(
                    MONGODB_URI,
                    serverSelectionTimeoutMS=5000,
                    connectTimeoutMS=5000,
                )
                self.mongo_client.admin.command("ping")
                self.db = self.mongo_client.get_default_database()
                logger.info("MongoDB connected")
                break
            except ConnectionFailure as e:
                logger.warning(f"MongoDB connection attempt {attempt}/5 failed: {e}")
                if attempt == 5:
                    raise
                time.sleep(attempt * 2)

    def update_task(self, task_id: str, update: dict):
        """Update task document in MongoDB."""
        from bson import ObjectId
        self.db.tasks.update_one({"_id": ObjectId(task_id)}, {"$set": update})

    def push_logs(self, task_id: str, log_entries: list):
        """Append logs to task document."""
        from bson import ObjectId
        entries = [
            {
                "timestamp": datetime.fromisoformat(e["timestamp"]) if isinstance(e["timestamp"], str) else e["timestamp"],
                "level": e["level"],
                "message": e["message"],
            }
            for e in log_entries
        ]
        self.db.tasks.update_one(
            {"_id": ObjectId(task_id)},
            {"$push": {"logs": {"$each": entries}}},
        )

    def process_job(self, job_data: dict):
        """Process a single job from the queue."""
        task_id = job_data["taskId"]
        operation = job_data["operation"]
        input_text = job_data["inputText"]

        logger.info(f"[Worker:{WORKER_ID}] Processing task {task_id} - operation: {operation}")

        # Mark as running
        self.update_task(task_id, {
            "status": "running",
            "startedAt": datetime.now(timezone.utc),
        })
        self.push_logs(task_id, [{"timestamp": datetime.now(timezone.utc).isoformat(), "level": "info", "message": f"Worker {WORKER_ID} picked up the task."}])

        try:
            result, logs = process_operation(operation, input_text)

            # Mark as success
            self.push_logs(task_id, logs)
            self.update_task(task_id, {
                "status": "success",
                "result": result,
                "completedAt": datetime.now(timezone.utc),
            })
            self.push_logs(task_id, [{"timestamp": datetime.now(timezone.utc).isoformat(), "level": "info", "message": "Task completed with status: success"}])
            logger.info(f"Task {task_id} completed successfully")

        except Exception as e:
            error_msg = str(e)
            logger.error(f"Task {task_id} failed: {error_msg}")
            self.push_logs(task_id, [{"timestamp": datetime.now(timezone.utc).isoformat(), "level": "error", "message": f"Task failed: {error_msg}"}])
            self.update_task(task_id, {
                "status": "failed",
                "error": error_msg,
                "completedAt": datetime.now(timezone.utc),
            })

    def run(self):
        """Main worker loop - poll Redis queue for jobs."""
        logger.info(f"Worker {WORKER_ID} started. Polling queue: {QUEUE_KEY}")

        while self.running:
            try:
                # Blocking pop with timeout (graceful shutdown support)
                result = self.redis_client.brpop(QUEUE_KEY, timeout=POLL_INTERVAL)

                if result is None:
                    continue  # Timeout, check self.running again

                _, raw_job = result
                job_data = json.loads(raw_job)
                self.process_job(job_data)

            except redis.exceptions.ConnectionError as e:
                logger.error(f"Redis connection lost: {e}. Reconnecting...")
                time.sleep(5)
                try:
                    self.connect()
                except Exception:
                    logger.error("Failed to reconnect. Exiting.")
                    sys.exit(1)

            except Exception as e:
                logger.error(f"Unexpected error in worker loop: {e}", exc_info=True)
                time.sleep(1)

        logger.info(f"Worker {WORKER_ID} stopped.")


def main():
    worker = TaskWorker()

    logger.info("Connecting to services...")
    worker.connect()

    worker.run()


if __name__ == "__main__":
    main()
