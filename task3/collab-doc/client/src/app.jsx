import React, { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";

/*
  Simple collaborative text editor:
  - Enter a doc ID and click Join Document
  - Edits are emitted as "doc-change" (debounced) and broadcast to room
  - The server saves every change to MongoDB
*/

const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:4000";

export default function App() {
  const [docId, setDocId] = useState("example-doc");
  const [joined, setJoined] = useState(false);
  const [content, setContent] = useState("");
  const [status, setStatus] = useState("Not connected");
  const socketRef = useRef(null);
  const localChangeRef = useRef(false);
  const saveTimerRef = useRef(null);

  useEffect(() => {
    // cleanup on unmount
    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  function joinDocument() {
    if (!docId.trim()) {
      alert("Please enter a document ID");
      return;
    }

    // if already connected, disconnect first
    if (socketRef.current) {
      socketRef.current.disconnect();
    }

    const socket = io(SERVER_URL, { transports: ["websocket", "polling"] });
    socketRef.current = socket;

    socket.on("connect", () => {
      setStatus("Connected");
      socket.emit("join-doc", docId);
    });

    socket.on("doc-content", (serverContent) => {
      // initial load from server
      localChangeRef.current = true;
      setContent(serverContent || "");
      setTimeout(() => (localChangeRef.current = false), 50);
    });

    // changes coming from other clients
    socket.on("remote-change", (newContent) => {
      // avoid overriding local typing if user is in middle of typing heavily
      localChangeRef.current = true;
      setContent(newContent);
      setTimeout(() => (localChangeRef.current = false), 50);
    });

    socket.on("disconnect", () => setStatus("Disconnected"));

    setJoined(true);
    setStatus("Joined: " + docId);
  }

  // emit changes to server (debounced)
  function emitChangeDebounced(newContent) {
    if (!socketRef.current) return;
    // clear previous timer
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

    // small debounce to reduce traffic
    saveTimerRef.current = setTimeout(() => {
      socketRef.current.emit("doc-change", { docId, content: newContent });
    }, 300); // 300ms
  }

  // handle local edits
  function onTextChange(e) {
    const newValue = e.target.value;
    setContent(newValue);

    // indicate this is a local change to avoid re-applying immediately from remote
    localChangeRef.current = true;
    emitChangeDebounced(newValue);

    // small flag reset
    setTimeout(() => (localChangeRef.current = false), 400);
  }

  return (
    <div style={styles.page}>
      <h1>Collaborative Document Editor</h1>
      <div style={styles.row}>
        <input
          value={docId}
          onChange={(e) => setDocId(e.target.value)}
          placeholder="Document ID (any string)"
          style={styles.input}
        />
        <button onClick={joinDocument} style={styles.button}>
          Join Document
        </button>
        <div style={{ marginLeft: 12 }}>{status}</div>
      </div>

      <textarea
        value={content}
        onChange={onTextChange}
        placeholder={joined ? "Start typing..." : "Join a document first"}
        style={styles.textarea}
        rows={20}
      />

      <div style={{ marginTop: 10, color: "#666", fontSize: 13 }}>
        Tip: Open the same document ID in multiple tabs to test real-time syncing.
      </div>
    </div>
  );
}

const styles = {
  page: {
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Arial",
    maxWidth: 900,
    margin: "40px auto",
    padding: 16
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    marginBottom: 12
  },
  input: {
    padding: "8px 10px",
    fontSize: 14,
    flex: 1
  },
  button: {
    padding: "8px 12px",
    fontWeight: 600,
    cursor: "pointer"
  },
  textarea: {
    width: "100%",
    fontSize: 15,
    padding: 12,
    borderRadius: 6,
    border: "1px solid #ddd",
    resize: "vertical",
    minHeight: 360
  }
};
