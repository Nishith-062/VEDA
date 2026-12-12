<div align="center">
  <h1>📚 VEDA</h1>
  <p><strong>A Next-Generation EdTech Platform with Live Streaming, Slide Syncing, and PWA Support</strong></p>

  <!-- Live Demo Placeholder -->
  <a href="https://veda-gamma.vercel.app/login"><strong>🚀 View Live Demo</strong></a> 
  <br />
  <br />

  <!-- Screenshots Placeholder -->
  <img src="https://via.placeholder.com/800x400.png?text=VEDA+Platform+Screenshot" alt="VEDA Screenshot" />
</div>

<br />

## 📖 About The Project

**VEDA** is a comprehensive educational technology platform thoughtfully designed to bridge the gap between teachers and students. Built on modern web technologies, it features immersive live broadcasting, low-bandwidth audio-slide syncing, and full offline/PWA capabilities. 

Whether it's managing interactive live classes, sharing lecture materials, or accessing recorded sessions seamlessly across diverse network conditions, VEDA provides a robust and scalable solution for online learning.

## ✨ Key Features

- **👨‍🏫 Multi-Role Dashboards**: Dedicated interfaces for Admins, Teachers, and Students.
- **🎥 Live Video Broadcasting**: High-quality, real-time virtual classrooms powered by LiveKit & Stream.
- **📻 Low-Bandwidth Audio & Slide Sync**: Specially crafted low-data mode syncing teacher's audio with lesson slides.
- **📱 Progressive Web App (PWA)**: Installable on multiple platforms with offline support and local caching via IndexedDB.
- **🌐 Multi-Language Support (i18n)**: Fully internationalized platform allowing users to select their preferred language.
- **☁️ Extensive Media Processing**: Advanced handling of PDF to image conversion, video/audio compression (FFmpeg), and cloud storage (Cloudinary).
- **🔒 Secure Authentication**: Email verification, JWT-based secure sessions, and encrypted passwords.
- **🔔 Real-time Notifications**: Integrated Firebase and Web-Push for instant updates.

## 🛠️ Tech Stack

### Frontend
- **Framework:** React 19 + Vite
- **Styling:** Tailwind CSS 
- **State Management:** Zustand
- **Routing:** React Router DOM v7
- **Real-Time Communication:** @livekit/components-react, @stream-io/video-react-sdk
- **PWA & Storage:** Vite PWA Plugin, idb (IndexedDB)
- **Internationalization:** i18next, react-i18next

### Backend
- **Core:** Node.js, Express.js
- **Database:** MongoDB & Mongoose
- **Authentication:** JWT, bcryptjs, Firebase Admin
- **Media & Storage:** Cloudinary, Multer, fluent-ffmpeg, canvas
- **PDF Processing:** pdf-poppler, pdf2pic, sharp
- **Mail Services:** SendGrid, Mailtrap

## 📂 Project Structure

```text
VEDA/
├── backend/                  # Express.js server
│   ├── src/
│   │   ├── server.js         # Entry point (DB connect + listen)
│   │   ├── app.js            # Express app, middleware, /api mount
│   │   ├── config/           # env, db, cloudinary, livekit, webpush
│   │   ├── controllers/      # Request handlers, one per feature area
│   │   ├── middleware/       # Auth (protectRoute) and multer uploads
│   │   ├── models/           # Mongoose schemas
│   │   ├── routes/           # API endpoints (index.js mounts them all)
│   │   ├── services/         # Email, JWT, media (ffmpeg + Cloudinary)
│   │   └── scripts/seed.js   # Demo data seeder (npm run seed)
│   ├── .env.example
│   └── package.json
│
├── frontend/                 # React + Vite PWA
│   ├── src/
│   │   ├── api/              # Axios client + one module per backend area
│   │   ├── components/       # layout/, common/, admin/, student/, teacher/, landing/
│   │   ├── hooks/            # Custom React hooks
│   │   ├── i18n/             # i18next setup + locales/*.json
│   │   ├── lib/              # IndexedDB offline storage
│   │   ├── pages/            # auth/, admin/, teacher/, student/
│   │   ├── pwa/              # Service worker + install/registration helpers
│   │   ├── routes/           # AppRoutes + role-based ProtectedRoute
│   │   ├── store/            # Zustand auth store
│   │   └── config.js         # Backend URL (VITE_API_URL)
│   ├── public/               # Static assets & PWA icons
│   ├── .env.example
│   └── package.json
└── README.md
```

## 🗺️ Roadmap

Planned features (free AI tools, low-bandwidth improvements, account security) are designed in [docs/design.md](docs/design.md).

## 🚀 Getting Started

Follow these steps to set up the project locally.

### Prerequisites

- Node.js (v18 or higher recommended)
- MongoDB running locally or a MongoDB Atlas URI
- API Keys for Cloudinary, LiveKit, Firebase, and SendGrid (for full functionality)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/your-username/VEDA.git
   cd VEDA
   ```

2. **Set up the Backend**
   ```bash
   cd backend
   npm install
   ```
   *Copy `backend/.env.example` to `backend/.env` and fill in the values.*

3. **Set up the Frontend**
   ```bash
   cd ../frontend
   npm install
   ```
   *Copy `frontend/.env.example` to `frontend/.env`. Set `VITE_API_URL=http://localhost:3000` to use your local backend.*

### Running Locally

Open two separate terminals to run the frontend and backend servers simultaneously.

**Terminal 1 (Backend):**
```bash
cd backend
npm run dev
```

**Terminal 2 (Frontend):**
```bash
cd frontend
npm run dev
```

Your frontend should now be running on `http://localhost:5173` and the backend on `http://localhost:3000` (or the `PORT` in `backend/.env`).

> **Tip:** set `EMAIL_PROVIDER=console` in `backend/.env` during development. Emails are not sent; their links (verification, password reset, invites) are printed in the backend terminal instead.

### Admin accounts

Admins can't sign up from the website. Create the first admin of a college from the `backend` folder:

```bash
npm run create-admin -- --email head@college.edu --name "Dr. Rao" --college "My College"
```

It prints a one-time link (valid 24 hours) for the new admin to set their password. After that, admins can invite more admins from the dashboard, and approve teachers who sign up.

`npm run audit-admins` lists every admin account, which helps find accounts created before public Admin signup was removed.

### Database migrations

After deploying a new version, run any pending index migrations once (safe to repeat):

```bash
cd backend
npm run migrate
```

### AI worker (transcripts)

Lecture transcripts, offline transcript search, automatic slide timing and AI notes come from a separate **AI worker** that runs free, open-source tools (whisper.cpp, tesseract.js, Ollama) on any computer you have, or a free Google Colab session. Set `WORKER_TOKEN` in `backend/.env`, then follow [worker/README.md](worker/README.md). Queue older lectures with `npm run ai:backfill` in `backend`.

### Tests

```bash
cd backend && npm test    # API tests; start their own in-memory MongoDB (first run downloads it)
cd worker && npm test     # AI worker logic (no whisper.cpp needed)
cd frontend && npm test   # offline transcript search
```

None of them need a database, API keys or AI models.

## 🤝 Contributing

Contributions are what make the open-source community such an amazing place to learn, inspire, and create. Any contributions you make are **greatly appreciated**.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📄 License

Distributed under the ISC License. See `LICENSE` for more information.

---
<p align="center">Made with ❤️ for modern interactive education.</p>
