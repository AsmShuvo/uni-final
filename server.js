// server.js
const express = require("express");
const cors = require("cors");
const session = require("express-session");
const morgan = require("morgan");
const { MongoClient, ObjectId } = require("mongodb");
const path = require("path");
const multer = require("multer");
const bcrypt = require("bcrypt");
const fs = require("fs");

const app = express();
const PORT = 8080;

// 🔹 Your student ID MUST be hardcoded in the path (coursework requirement)
const STUDENT_ID = "M01028026";

// ------------------ Middleware ------------------
app.use(
  cors({
    origin: ["http://127.0.0.1:5500", "http://localhost:5500"],
    credentials: true,
  })
);

app.use(express.json());
app.use(morgan("dev"));

app.use(
  session({
    secret: "change-this-to-a-long-random-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: false, // true if you use HTTPS
    },
  })
);

// ------------------ Debug Handlers ------------------
process.on("unhandledRejection", (reason) =>
  console.error("Unhandled Rejection:", reason)
);
process.on("uncaughtException", (err) =>
  console.error("Uncaught Exception:", err)
);

// ------------------ MongoDB ------------------
// Local MongoDB server on default port, database "myUniConnect"
// const mongoUri = "mongodb://127.0.0.1:27017";
const mongoUri = `mongodb+srv://mobikeUser:WNxZeagYCsg7NyhW@cluster0.jgp414t.mongodb.net/mobikeDB?retryWrites=true&w=majority&appName=Cluster0`
const client = new MongoClient(mongoUri);

// ------------------ File Upload ------------------
const uploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadsDir),
  filename: (_, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
    const safeName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, "");
    cb(null, unique + "-" + safeName);
  },
});
const upload = multer({ storage });

// Serve uploaded files
app.use("/uploads", express.static(uploadsDir));

// ------------------ Start Server ------------------
(async () => {
  await client.connect();
  console.log("MongoDB connected");

  const db = client.db("myUniConnect"); // same name for everything
  const usersCollection = db.collection("users");
  const postsCollection = db.collection("posts");
  const followsCollection = db.collection("follows");

  const apiRouter = express.Router();

  // --------- Session-auth middleware (for follow/feed) ----------
  function requireLogin(req, res, next) {
    if (!req.session.user) {
      return res
        .status(401)
        .json({ success: false, message: "Login required" });
    }
    req.user = req.session.user; // {_id (string), name, email, university, studentId}
    next();
  }

  // ---------- LOGIN ROUTES ----------
  // Check login status
  apiRouter.get("/login", (req, res) => {
    if (req.session.user) {
      return res.json({ loggedIn: true, user: req.session.user });
    }
    res.json({ loggedIn: false });
  });

  // Perform login
  apiRouter.post("/login", async (req, res) => {
    try {
      const { email, studentId, password } = req.body;

      if (!email && !studentId) {
        return res.status(400).json({
          success: false,
          message: "Please provide email or student ID.",
        });
      }

      const query = {};
      if (email) query.email = email;
      if (studentId) query.studentId = studentId;

      const user = await usersCollection.findOne(query);
      if (!user) {
        return res
          .status(404)
          .json({ success: false, message: "User not found. Please register." });
      }

      const ok = await bcrypt.compare(password, user.passwordHash);
      if (!ok) {
        return res
          .status(401)
          .json({ success: false, message: "Incorrect password" });
      }

      // Store only what we need in the session
      req.session.user = {
        _id: user._id.toString(), // store as string for simplicity
        name: user.name,
        email: user.email,
        university: user.university,
        studentId: user.studentId,
      };

      console.log("SESSION AFTER LOGIN:", req.session.user);

      res.json({
        success: true,
        message: "Login successful",
        user: req.session.user,
      });
    } catch (err) {
      console.error(err);
      res
        .status(500)
        .json({ success: false, message: "Server error during login" });
    }
  });

  // Logout
  apiRouter.delete("/login", (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res
          .status(500)
          .json({ success: false, message: "Could not log out." });
      }
      res.clearCookie("connect.sid");
      res.json({ success: true, message: "Logged out" });
    });
  });

  // ---------- CONTENTS (POSTS) ----------
  // PUBLIC: NO LOGIN REQUIRED
  apiRouter.post("/contents", async (req, res) => {
    try {
      console.log("SESSION IN /contents:", req.session.user);

      const { title, description, imageUrl } = req.body;

      if (!title || !description) {
        return res.status(400).json({
          success: false,
          message: "Title and description are required",
        });
      }

      const sessionUser = req.session.user || null;

      const post = {
        title,
        description,
        imageUrl: imageUrl || null,
        authorId: sessionUser ? sessionUser._id : null,
        author: sessionUser
          ? {
              _id: sessionUser._id,
              name: sessionUser.name,
              email: sessionUser.email,
              university: sessionUser.university,
            }
          : null,
        posted: new Date(),
      };

      await postsCollection.insertOne(post);
      res.status(201).json({ success: true, message: "Post created", post });
    } catch (err) {
      console.error(err);
      res
        .status(500)
        .json({ success: false, message: "Server error creating post" });
    }
  });

  // PUBLIC search contents
  apiRouter.get("/contents", async (req, res) => {
    try {
      const q = (req.query.q || "").trim();

      const filter = q
        ? {
            $or: [
              { title: { $regex: q, $options: "i" } },
              { description: { $regex: q, $options: "i" } },
              { "author.name": { $regex: q, $options: "i" } },
              { "author.university": { $regex: q, $options: "i" } },
            ],
          }
        : {};

      const results = await postsCollection
        .find(filter)
        .sort({ posted: -1 })
        .toArray();

      res.json({ success: true, results });
    } catch (err) {
      console.error(err);
      res
        .status(500)
        .json({ success: false, message: "Server error searching contents" });
    }
  });

  // ---------- FOLLOW SYSTEM (login required) ----------
  apiRouter.post("/follow", requireLogin, async (req, res) => {
    try {
      const { userId } = req.body;
      const currentUserId = req.user._id;

      if (!userId) {
        return res
          .status(400)
          .json({ success: false, message: "userId is required" });
      }

      if (userId === currentUserId) {
        return res
          .status(400)
          .json({ success: false, message: "You cannot follow yourself" });
      }

      const target = await usersCollection.findOne({
        _id: new ObjectId(userId),
      });
      if (!target) {
        return res
          .status(404)
          .json({ success: false, message: "Target user not found" });
      }

      const already = await followsCollection.findOne({
        followerId: currentUserId,
        followingId: userId,
      });

      if (already) {
        return res.json({ success: true, message: "Already following" });
      }

      await followsCollection.insertOne({
        followerId: currentUserId,
        followingId: userId,
        followedAt: new Date(),
      });

      res.json({ success: true, message: "Followed user" });
    } catch (err) {
      console.error(err);
      res
        .status(500)
        .json({ success: false, message: "Server error during follow" });
    }
  });

  apiRouter.delete("/follow", requireLogin, async (req, res) => {
    try {
      const { userId } = req.body;
      const currentUserId = req.user._id;

      if (!userId) {
        return res
          .status(400)
          .json({ success: false, message: "userId is required" });
      }

      const result = await followsCollection.deleteOne({
        followerId: currentUserId,
        followingId: userId,
      });

      if (!result.deletedCount) {
        return res
          .status(404)
          .json({ success: false, message: "You are not following this user" });
      }

      res.json({ success: true, message: "Unfollowed user" });
    } catch (err) {
      console.error(err);
      res
        .status(500)
        .json({ success: false, message: "Server error during unfollow" });
    }
  });

  apiRouter.get("/followings", requireLogin, async (req, res) => {
    try {
      const currentUserId = req.user._id;
      const follows = await followsCollection
        .find({ followerId: currentUserId })
        .toArray();

      const following = follows.map((f) => f.followingId);
      res.json({ success: true, following });
    } catch (err) {
      console.error(err);
      res.status(500).json({
        success: false,
        message: "Server error getting followings",
      });
    }
  });

  // Feed = posts by me + people I follow (login required)
  apiRouter.get("/feed", requireLogin, async (req, res) => {
    try {
      const currentUserId = req.user._id;
      const follows = await followsCollection
        .find({ followerId: currentUserId })
        .toArray();

      const followingIds = follows.map((f) => f.followingId);
      const idsForFeed = [currentUserId, ...followingIds];

      const posts = await postsCollection
        .find({ authorId: { $in: idsForFeed } })
        .sort({ posted: -1 })
        .toArray();

      res.json({ success: true, feed: posts });
    } catch (err) {
      console.error(err);
      res
        .status(500)
        .json({ success: false, message: "Server error loading feed" });
    }
  });

  // ---------- UPLOAD (PUBLIC) ----------
  apiRouter.post("/upload", upload.single("file"), (req, res) => {
    if (!req.file) {
      return res
        .status(400)
        .json({ success: false, message: "No file uploaded." });
    }
    try {
      const url = `${req.protocol}://${req.get("host")}/uploads/${
        req.file.filename
      }`;
      res.json({ success: true, url });
    } catch (err) {
      console.error(err);
      res.status(500).json({
        success: false,
        message: "Error processing file upload.",
      });
    }
  });

  // ---------- USERS ROUTES (Registration + search) ----------
  const userRoutesFactory = require("./routes/users.js");
  const userRoutes = userRoutesFactory(usersCollection);
  apiRouter.use("/users", userRoutes);

  // Mount everything under /{STUDENT_ID}
  app.use(`/${STUDENT_ID}`, apiRouter);

  app.listen(PORT, () => console.log("Server running on port", PORT));
})();
