Hello Team,

I have completed the AI Task Processing Platform assignment using MERN stack, Python worker, Redis, MongoDB, and Docker.

The system includes:
- User authentication (JWT based)
- Task creation with title, input text, and operation
- Asynchronous task processing using Redis queue and Python worker
- Task status tracking (pending, running, success, failed)
- Task results and logs stored in MongoDB
- Fully containerized setup using Docker Compose

---

Project Architecture:
Frontend → Backend API → Redis Queue → Python Worker → MongoDB

---

How to Run the Project:

1. Clone the repository:
   git clone <repo-link>
   cd ai-task-platform

2. Install dependencies (if running without Docker):

Frontend:
   npm install

Backend:
   npm install

Worker (Python):
   pip install -r requirements.txt

3. Start the project using Docker:
   docker-compose up --build

---

Application URLs:
Frontend: http://localhost:3000  
Backend API: http://localhost:5000  

---

Main Dependencies:

Frontend:
- react
- axios
- react-router-dom

Backend:
- express
- mongoose
- jsonwebtoken
- bcryptjs
- cors
- dotenv
- helmet
- express-rate-limit
- redis

Worker:
- redis
- pymongo
- requests

---

All services are running successfully in a Docker environment.

Thank you for reviewing my submission.

Regards,  
kasim