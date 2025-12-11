// tools/exportCollections.js
const { MongoClient } = require("mongodb");
const fs = require("fs");
const path = require("path");

(async () => {
  // Use your local MongoDB for export (adjust if needed)
  const uri = "mongodb://127.0.0.1:27017";
  const client = new MongoClient(uri);

  try {
    await client.connect();
    const db = client.db("myUniConnect"); // same as in server.js

    const outdir = path.join(__dirname, "..", "dump");
    if (!fs.existsSync(outdir)) fs.mkdirSync(outdir);

    const collections = ["users", "posts", "follows"];

    for (const name of collections) {
      const col = db.collection(name);
      const docs = await col.find({}).toArray();
      fs.writeFileSync(
        path.join(outdir, name + ".json"),
        JSON.stringify(docs, null, 2)
      );
      console.log("Exported", name);
    }

    console.log("Export complete. Files in", outdir);
  } catch (e) {
    console.error("Export failed", e);
  } finally {
    await client.close();
  }
})();
