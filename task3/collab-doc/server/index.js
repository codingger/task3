import express from "express";
import http from "http";
import { Server } from "socket.io";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/collab-doc";
const PORT = process.env.PORT || 4000;

// ---------- Mongoose setup ----------
await mongoose.connect(MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true
});
console.log("✅ Connected to MongoDB");

// Document schema
const DocSchema = new mongoose.Schema({
  _id: String, // docId (provided by client)
  content: { type: String, default: "" },
  updatedAt: { type: Date, default: Date.now }
}, { timestamps: true });

const Doc = mongoose.model("Doc", DocSchema);

// ---------- Express + Socket.IO ----------
const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true } // allow client on any origin for local dev
});

// Simple REST endpoint to fetch doc (optional)
app.get("/api/docs/:id", async (req, res) => {
  const id = req.params.id;
  let doc = await Doc.findById(id).lean();
  if (!doc) {
    doc = await Doc.create({ _id: id, content: "" });
  }
  res.json({ id: doc._id, content: doc.content, updatedAt: doc.updatedAt });
});

// Socket.IO real-time logic
io.on("connection", (socket) => {
  console.log("🔌 client connected:", socket.id);

  // join a document room
  socket.on("join-doc", async (docId) => {
    if (!docId) return;
    socket.join(docId);
    console.log(`${socket.id} joined ${docId}`);

    // load existing document or create
    let doc = await Doc.findById(docId);
    if (!doc) {
      doc = await Doc.create({ _id: docId, content: "" });
    }

    // send current content to the joining client
    socket.emit("doc-content", doc.content);
  });

  // when a client sends a change
  // payload: { docId, content }
  socket.on("doc-change", async (payload) => {
    try {
      const { docId, content } = payload || {};
      if (!docId) return;

      // broadcast to other clients in same room
      socket.to(docId).emit("remote-change", content);

      // persist latest content (simple immediate save)
      await Doc.findByIdAndUpdate(docId, { content, updatedAt: new Date() }, { upsert: true });
    } catch (err) {
      console.error("Error saving doc:", err);
    }
  });

  socket.on("disconnect", () => {
    console.log("🔌 client disconnected:", socket.id);
  });
});

server.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
