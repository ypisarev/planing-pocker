// npm i express socket.io
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const crypto = require("crypto");
const Estimates = require("./public/estimates");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static(path.join(__dirname, "public")));

// Routes for clean URLs (without .html)
const pages = ['index', 'pm', 'pm-control', 'participant', '404'];
pages.forEach(page => {
  app.get(`/${page === 'index' ? '' : page}`, (req, res) => {
    res.sendFile(path.join(__dirname, "public", `${page}.html`));
  });
});

// Rooms state: roomId -> roomState
const rooms = new Map();

function getRoom(roomId = "lobby") {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      id: roomId,
      options: [...Estimates.defaults],
      isRunning: false,
      endsAt: null,
      votes: {},            // name -> option
      users: {},            // socket.id -> name
      pmSocketId: null,     // who can control timer
      pmKey: crypto.randomBytes(16).toString("hex"),
      ticker: null,
      showNames: true       // default show names in results
    });
  }
  return rooms.get(roomId);
}

function tally(room) {
  const counts = Object.fromEntries(room.options.map(o => [o, 0]));
  for (const opt of Object.values(room.votes)) {
    if (counts[opt] !== undefined) counts[opt]++;
  }
  return counts;
}

io.on("connection", (socket) => {
  let joinedRoomId = null;

  socket.on("join", (payload) => {
    if (joinedRoomId) return;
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
      options: room.options,
      state: {
        isRunning: room.isRunning,
        endsAt: room.endsAt,
        votes: room.votes
      }
    });
  });

  socket.on("setOptions", (options, reply) => {
    if (typeof reply !== "function") return;
    const room = rooms.get(joinedRoomId);
    if (!room || room.pmSocketId !== socket.id) return reply("forbidden");
    if (room.isRunning) return reply("running");
    const error = Estimates.validate(options);
    if (error) return reply(error);
    room.options = options;
    room.votes = {};
    io.to(room.id).emit("optionsChanged", options);
    reply(null);
  });

  socket.on("start", (payload) => {
    const roomId = joinedRoomId || "lobby";
    const room = getRoom(roomId);
    // allow start if PM (has control) or there is at least one user in the room
    const userCount = Object.keys(room.users).length;
    if (!(room.pmSocketId === socket.id || userCount >= 1)) return;
    if (room.isRunning) return;
    const secs = Math.max(5, Math.min(3600, parseInt((payload?.duration ?? 60), 10) || 60));
    // Store showNames setting from PM client
    if (payload && typeof payload.showNames === 'boolean') {
      room.showNames = payload.showNames;
    }
    room.isRunning = true;
    room.endsAt = Date.now() + secs * 1000;
    room.votes = {};
    io.to(roomId).emit("started", { endsAt: room.endsAt, showNames: room.showNames });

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
        const votesToSend = room.showNames ? room.votes : {};
        io.to(roomId).emit("finished", { results: tally(room), votes: votesToSend });
      }
    }, 200);
  });

  socket.on("stop", () => {
    const roomId = joinedRoomId || "lobby";
    const room = getRoom(roomId);
    // allow stop by any user while running
    if (!room.isRunning) return;
    if (room.ticker) {
      clearInterval(room.ticker);
      room.ticker = null;
    }
    room.isRunning = false;
    room.endsAt = null;
    const votesToSend = room.showNames ? room.votes : {};
    io.to(roomId).emit("finished", { results: tally(room), votes: votesToSend });
  });

  socket.on("vote", (opt) => {
    const roomId = joinedRoomId || "lobby";
    const room = getRoom(roomId);
    const name = room.users[socket.id];
    if (!room.isRunning || !name || !room.options.includes(opt)) return;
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
app.post("/api/create-room", express.json({ limit: "8kb" }), (req, res) => {
  const options = req.body?.options === undefined ? Estimates.defaults : req.body.options;
  const error = Estimates.validate(options);
  if (error) return res.status(400).json({ error });
  const id = crypto.randomBytes(6).toString("hex");
  const room = getRoom(id);
  room.options = [...options];
  // Regenerate pmKey for this new room
  room.pmKey = crypto.randomBytes(16).toString("hex");
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "http").split(",")[0];
  const host = req.headers.host;
  const base = `${proto}://${host}`;
  const participantUrl = `${base}/participant?room=${id}`;
  const pmUrl = `${base}/pm-control?room=${id}&pm=1&key=${room.pmKey}`;
  res.json({ roomId: id, participantUrl, pmUrl });
});

// 404 handler - must be after all other routes
app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, "public", "404.html"));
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
