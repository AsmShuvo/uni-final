// routes/users.js
const express = require("express");
const bcrypt = require("bcrypt");

const SALT_ROUNDS = 10;

function userRoutesFactory(usersCollection) {
  const router = express.Router();

  // USER REGISTRATION
  router.post("/", async (req, res) => {
    try {
      const { name, email, university, studentId, password } = req.body;

      if (!name || !email || !university || !studentId || !password) {
        return res
          .status(400)
          .json({ success: false, message: "All fields are required." });
      }

      const existingUser = await usersCollection.findOne({
        $or: [{ email }, { studentId }],
      });

      if (existingUser) {
        return res.status(409).json({
          success: false,
          message: "User with this email or student ID already exists.",
        });
      }

      const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

      const newUser = {
        name,
        email,
        university,
        studentId,
        passwordHash,
        createdAt: new Date(),
      };

      await usersCollection.insertOne(newUser);

      res.status(201).json({
        success: true,
        message: "User registered successfully",
        user: {
          name,
          email,
          university,
          studentId,
          createdAt: newUser.createdAt,
        },
      });
    } catch (err) {
      console.error(err);
      res
        .status(500)
        .json({ success: false, message: "Server error registering user" });
    }
  });

  // USER SEARCH
  router.get("/", async (req, res) => {
    try {
      const query = (req.query.q || "").trim();

      const filter = query
        ? {
            $or: [
              { name: { $regex: query, $options: "i" } },
              { university: { $regex: query, $options: "i" } },
              { email: { $regex: query, $options: "i" } },
            ],
          }
        : {};

      const users = await usersCollection
        .find(filter)
        .project({ passwordHash: 0 })
        .toArray();

      res.json({ success: true, results: users });
    } catch (err) {
      console.error(err);
      res
        .status(500)
        .json({ success: false, message: "Server error searching users" });
    }
  });

  return router;
}

module.exports = userRoutesFactory;
