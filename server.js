const express = require("express");
const Replicate = require("replicate");
const cors = require("cors");
const path = require("path");
require("dotenv").config();

const app = express();
app.use(express.json());
app.use(cors());

const replicate = new Replicate({
  auth: process.env.REPLICATE_API_TOKEN,
});

// Health check
app.get("/", (req, res) => {
  res.json({ status: "VisionAI image-to-video backend running" });
});

// STEP 1 + 2: TEXT → IMAGE → VIDEO
app.post("/api/generate", async (req, res) => {
  try {
    const { prompt } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: "Prompt is required" });
    }

    console.log("📝 Prompt received:", prompt);
    app.use(express.static(path.join(__dirname, "public")));
    
    // -------- STEP 1: TEXT → IMAGE --------
    console.log("🎨 Generating image...");
    const imagePrediction = await replicate.predictions.create({
      version: "ac732df83cea7fff18b8472768c88ad041fa750ff7682a21a5b1f5f44aab7b2c", // SD 1.5
      input: {
        prompt: prompt,
        width: 512,
        height: 512,
        num_outputs: 1,
      },
    });

    // Wait until image is ready
    let imageResult;
    while (!imageResult || imageResult.status !== "succeeded") {
      imageResult = await replicate.predictions.get(imagePrediction.id);
      if (imageResult.status === "failed") {
        throw new Error("Image generation failed");
      }
      await new Promise((r) => setTimeout(r, 2000));
    }

    const imageUrl = imageResult.output[0];
    console.log("🖼 Image ready:", imageUrl);

    // -------- STEP 2: IMAGE → VIDEO --------
    console.log("🎞 Generating video...");
    const videoPrediction = await replicate.predictions.create({
      version: "3f04571b4de55c05364808383a8b42c676991090", // Stable Video Diffusion
      input: {
        input_image: imageUrl,
        motion_bucket_id: 127,
        fps: 6,
        num_frames: 14,
      },
    });

    res.json({
      id: videoPrediction.id,
      status: videoPrediction.status,
    });
  } catch (err) {
    console.error("❌ Generation error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// STEP 3: POLL VIDEO STATUS
app.get("/api/status/:id", async (req, res) => {
  try {
    const prediction = await replicate.predictions.get(req.params.id);

    console.log("📊 Video status:", prediction.status);

    res.json({
      status: prediction.status,
      videoUrl:
        prediction.status === "succeeded" && prediction.output
          ? prediction.output[0]
          : null,
      error: prediction.error || null,
    });
  } catch (err) {
    console.error("❌ Status error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () =>
  console.log(`🚀 VisionAI backend running on http://localhost:${PORT}`)
);

// SPA fallback (Express 5 safe)
app.use((req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

