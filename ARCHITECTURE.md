# TaskForge — Architecture Document
**AI Task Processing Platform | MERN + Python Worker + Kubernetes**

---

## 1. System Overview

TaskForge is a horizontally scalable task processing platform that allows users to submit text processing jobs, track their execution status in real-time, and view results and logs. The system is designed for high throughput and high availability using an async queue-based architecture.

```
┌─────────────────────────────────────────────────────────────────┐
│                         User Browser                            │
└──────────────────────────┬──────────────────────────────────────┘
                           │ HTTPS
                    ┌──────▼──────┐
                    │   Ingress   │  (nginx-ingress + cert-manager)
                    └──┬──────┬──┘
               ┌───────┘      └──────────┐
        ┌──────▼──────┐          ┌───────▼──────┐
        │  Frontend   │          │   Backend    │
        │  (React +   │          │  (Node.js +  │
        │   nginx)    │          │   Express)   │
        │  2-3 pods   │          │  2-3 pods    │
        └─────────────┘          └──────┬───────┘
                                        │
                          ┌─────────────┼─────────────┐
                   ┌──────▼──────┐      │      ┌──────▼──────┐
                   │   MongoDB   │      │      │    Redis    │
                   │  (Tasks +   │      │      │   Queue     │
                   │   Users)    │      │      │   + Cache)  │
                   └─────────────┘      │      └──────┬──────┘
                                        │             │
                                 ┌──────▼─────────────▼──────┐
                                 │     Python Worker Pool    │
                                 │    (2–10 pods via HPA)    │
                                 └───────────────────────────┘
```

---

## 2. Worker Scaling Strategy

### Horizontal Pod Autoscaler (HPA)
The worker deployment uses Kubernetes HPA configured with **CPU and Memory metrics**:
- **Min replicas:** 2 (always-on for high availability)
- **Max replicas:** 10
- **Scale-up trigger:** CPU > 70% OR Memory > 80%
- **Scale-down delay:** 5 minutes (prevents thrashing)

### Queue-Based Concurrency
Each worker pod independently polls Redis using `BRPOP` (blocking pop with timeout). This means:
- **No shared state** between workers — each job is atomically claimed by exactly one worker
- Workers scale independently without coordination overhead
- Graceful shutdown via SIGTERM: workers finish the current job before exiting

### Worker Lifecycle
```
Redis Queue  ──BRPOP──►  Worker picks job
                              │
                   MongoDB: status = 'running'
                              │
                    Process (uppercase/reverse/etc.)
                              │
                   MongoDB: status = 'success' | 'failed'
                              │
                   Append logs to task document
```

---

## 3. Handling High Task Volume (100k Tasks/Day)

**100k tasks/day ≈ 1.15 tasks/second average**, with peaks potentially 5–10×.

### Approach:

**Redis Queue Buffering**
- All incoming tasks are first written to MongoDB (status: pending), then pushed to Redis LIST
- Redis handles bursts effortlessly — it can queue millions of items in-memory
- Workers drain the queue at their own pace without back-pressure to the API

**Worker Auto-Scaling**
- HPA scales workers from 2 → 10 pods automatically during peak hours
- At 10 pods, assuming 1-2 seconds per task (string operations are fast), throughput = ~5–10 tasks/second = 430,000–864,000 tasks/day — well above 100k

**API Rate Limiting**
- 100 req/15min per IP (general), 10 req/15min for auth endpoints
- Prevents abuse and ensures fair resource distribution

**Database Indexes**
- Queries are fast even at high volume due to compound indexes (see Section 4)
- For extreme scale, MongoDB sharding on `userId` or time-based partitioning

**Future Enhancements for 10× Scale:**
- Redis Streams instead of LIST (consumer groups, message acknowledgment)
- Separate queue per operation type for priority lanes
- Dead Letter Queue for failed jobs (retry logic)
- Celery + Redis for more robust Python worker management

---

## 4. Database Indexing Strategy

### User Collection
```javascript
{ email: 1 }  // Unique index — login lookup
```

### Task Collection
```javascript
{ userId: 1, createdAt: -1 }   // Compound: user's tasks sorted by date (primary query)
{ status: 1 }                   // Status filter (admin/monitoring)
{ userId: 1, status: 1 }        // Combined: user's tasks by status (dashboard stats)
```

**Rationale:**
- The most common query is "give me tasks for user X sorted by date" — served entirely by the first index
- Dashboard stats (count by status per user) use the third compound index — no collection scans
- Text fields (inputText, result) are NOT indexed — they're large and not filtered by

**For 100k+ tasks:**
- Add TTL index on `completedAt` to auto-expire old tasks after 90 days
- Consider archiving completed tasks to a separate collection

---

## 5. Handling Redis Failure

Redis is used as a **queue broker only** — not as primary storage. This means:

### During Redis Outage:
1. **API continues to work** — users can create tasks (saved to MongoDB with status 'pending')
2. **Workers stop processing** — they detect connection loss and retry with exponential backoff
3. **Tasks stay in 'pending' state** — no data loss

### Recovery:
1. When Redis recovers, workers reconnect automatically (retry logic in `worker.py`)
2. Pending tasks in MongoDB can be re-queued via a recovery script:
   ```python
   # Recovery: re-queue all pending tasks
   pending = db.tasks.find({"status": "pending"})
   for task in pending:
       redis.lpush("task_queue", json.dumps({
           "taskId": str(task["_id"]),
           "operation": task["operation"],
           "inputText": task["inputText"]
       }))
   ```

### Mitigation:
- Redis Persistence: `appendonly yes` ensures queue survives pod restarts
- For production: Redis Sentinel or Redis Cluster for HA
- A cron job can periodically re-queue stale pending tasks (older than 5 minutes)

---

## 6. Staging vs Production Deployment

### GitOps with Argo CD + Kustomize Overlays

```
infra-repo/
├── k8s/
│   ├── base/           ← Shared manifests (deployments, services, etc.)
│   └── overlays/
│       ├── staging/    ← 1 replica each, debug logging, staging domain
│       └── production/ ← 3 replicas, warn logging, prod domain, HPA active
```

**Staging (`develop` branch):**
- 1 replica per service (cost-efficient)
- Debug-level logging
- Separate namespace: `taskforge-staging`
- Auto-sync on push to `develop`
- Uses same images as production (exact SHA tags)

**Production (`main` branch):**
- 3 replicas for backend/frontend, 2–10 for workers (HPA)
- Warn-level logging only
- Namespace: `taskforge`
- Auto-sync + self-heal enabled
- PodDisruptionBudgets ensure zero-downtime deployments

**Promotion Flow:**
```
Developer → PR → staging branch → CI builds → staging Argo syncs
       → Code review → merge to main → CI builds → prod Argo syncs
```

---

## 7. Security Architecture

| Layer | Control |
|-------|---------|
| Passwords | bcrypt (cost 12) |
| API Auth | JWT (HS256, 7d expiry) |
| HTTP Headers | Helmet.js |
| Rate Limiting | express-rate-limit (100/15min) |
| Secrets | K8s Secrets (never in git) — use Sealed Secrets or External Secrets |
| Containers | Non-root user (UID 1001) in all images |
| Network | ClusterIP services (no external exposure except via Ingress) |
| TLS | cert-manager + Let's Encrypt (auto-renewal) |

---

## 8. Technology Stack Summary

| Component | Technology | Reason |
|-----------|-----------|--------|
| Frontend | React + React Router | SPA, familiar ecosystem |
| Backend API | Node.js + Express | Fast I/O, JSON-native |
| Worker | Python | Rich text processing libraries |
| Database | MongoDB | Flexible schema for tasks + logs |
| Queue | Redis LIST | Simple, fast, reliable for jobs |
| Container Orchestration | Kubernetes (k3s) | Production-grade, auto-scaling |
| GitOps | Argo CD | Declarative, auditable deployments |
| CI/CD | GitHub Actions | Native git integration |
| Reverse Proxy | nginx-ingress | Standard K8s ingress |
| TLS | cert-manager | Automated certificate management |
