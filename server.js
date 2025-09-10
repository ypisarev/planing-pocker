// npm i express socket.io
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static(path.join(__dirname, "public")));

const OPTIONS = ["1h", "2h", "3h", "4h", "1d", "2d", "3d"];

// Rooms state: roomId -> roomState
const rooms = new Map();

function getRoom(roomId = "lobby") {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      id: roomId,
      isRunning: false,
      endsAt: null,
      votes: {},            // name -> option
      users: {},            // socket.id -> name
      pmSocketId: null,     // who can control timer
      pmKey: crypto.randomBytes(16).toString("hex"),
      ticker: null
    });
  }
  return rooms.get(roomId);
}

function tally(room) {
  const counts = Object.fromEntries(OPTIONS.map(o => [o, 0]));
  for (const opt of Object.values(room.votes)) {
    if (counts[opt] !== undefined) counts[opt]++;
  }
  return counts;
}

io.on("connection", (socket) => {
  let joinedRoomId = null;

  socket.on("join", (payload) => {
    // Support legacy string payload
    let name, roomId = "lobby", pmKey;
    if (typeof payload === "string") {
      name = payload;
    } else {
      name = payload?.name;
      roomId = (payload?.room || "lobby").toString().slice(0, 64);
      pmKey = payload?.pmKey;
    }

    const room = getRoom(roomId);
    const safe = (name || "").trim().slice(0, 32) || `Guest-${socket.id.slice(0, 4)}`;

    // Join socket.io room
    socket.join(roomId);
    joinedRoomId = roomId;
    // Save user name in this room
    room.users[socket.id] = safe;

    // PM claim if key matches and PM is not set
    let isPM = false;
    if (pmKey && room.pmKey && pmKey === room.pmKey) {
      room.pmSocketId = socket.id;
      isPM = true;
    }

    socket.emit("joined", safe);
    socket.emit("room", { id: roomId, isPM });
    io.to(roomId).emit("presence", Object.values(room.users));

    // Send init state for this room
    socket.emit("init", {
      options: OPTIONS,
      state: {
        isRunning: room.isRunning,
        endsAt: room.endsAt,
        votes: room.votes
      }
    });
  });

  socket.on("start", (payload) => {
    const roomId = joinedRoomId || "lobby";
    const room = getRoom(roomId);
    if (room.pmSocketId !== socket.id) return; // only PM
    if (room.isRunning) return;
    const secs = Math.max(5, Math.min(3600, parseInt((payload?.duration ?? 60), 10) || 60));
    room.isRunning = true;
    room.endsAt = Date.now() + secs * 1000;
    room.votes = {};
    io.to(roomId).emit("started", { endsAt: room.endsAt });

    // Clear any existing ticker for safety
    if (room.ticker) clearInterval(room.ticker);
    room.ticker = setInterval(() => {
      const remaining = Math.max(0, room.endsAt - Date.now());
      io.to(roomId).emit("tick", remaining);
      if (remaining <= 0) {
        clearInterval(room.ticker);
        room.ticker = null;
        room.isRunning = false;
        room.endsAt = null;
        io.to(roomId).emit("finished", { results: tally(room) });
      }
    }, 200);
  });

  socket.on("stop", () => {
    const roomId = joinedRoomId || "lobby";
    const room = getRoom(roomId);
    if (room.pmSocketId !== socket.id) return; // only PM
    if (!room.isRunning) return;
    if (room.ticker) {
      clearInterval(room.ticker);
      room.ticker = null;
    }
    room.isRunning = false;
    room.endsAt = null;
    io.to(roomId).emit("finished", { results: tally(room) });
  });

  socket.on("vote", (opt) => {
    const roomId = joinedRoomId || "lobby";
    const room = getRoom(roomId);
    const name = room.users[socket.id];
    if (!room.isRunning || !name || !OPTIONS.includes(opt)) return;
    room.votes[name] = opt; // можна змінювати вибір до завершення таймера
    io.to(roomId).emit("update", { votes: room.votes });
  });

  socket.on("disconnect", () => {
    const roomId = joinedRoomId || "lobby";
    const room = getRoom(roomId);
    if (room) {
      // If PM left, release control
      if (room.pmSocketId === socket.id) room.pmSocketId = null;
      delete room.users[socket.id];
      io.to(roomId).emit("presence", Object.values(room.users));
    }
  });
});

// Create room and provide invite links
app.post("/api/create-room", (req, res) => {
  const id = crypto.randomBytes(6).toString("hex");
  const room = getRoom(id);
  // Regenerate pmKey for this new room
  room.pmKey = crypto.randomBytes(16).toString("hex");
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "http").split(",")[0];
  const host = req.headers.host;
  const base = `${proto}://${host}`;
  const participantUrl = `${base}/participant.html?room=${id}`;
  const pmUrl = `${base}/pm-control.html?room=${id}&pm=1&key=${room.pmKey}`;
  res.json({ roomId: id, participantUrl, pmUrl });
});

const PORT = process.env.PORT || 3000;

// Optional Redis adapter for scaling
const REDIS_URL = process.env.REDIS_URL;
async function init() {
  if (REDIS_URL) {
    try {
      const { createAdapter } = require("@socket.io/redis-adapter");
      const { createClient } = require("redis");
      const pubClient = createClient({ url: REDIS_URL });
      const subClient = pubClient.duplicate();
      await pubClient.connect();
      await subClient.connect();
      io.adapter(createAdapter(pubClient, subClient));
      console.log("Socket.IO Redis adapter connected");
    } catch (err) {
      console.error("Failed to init Redis adapter:", err.message);
    }
  }
  server.listen(PORT, () =>
    console.log(`Listening on http://localhost:${PORT}`)
  );
}

init();
