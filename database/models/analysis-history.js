const mongoose = require("mongoose");

const resultSchema = new mongoose.Schema({
  title: { type: String, required: true, maxlength: 180 },
  sourceLanguage: {
    type: String,
    required: true,
    enum: ["English", "Hindi", "Odia", "Sanskrit", "Punjabi", "Urdu", "Other"]
  },
  simplifiedText: { type: String, required: true },
  summary: { type: String, required: true },
  keyTakeaways: { type: [String], default: [] },
  translation: { type: String, default: "" }
}, { _id: false });

const analysisHistorySchema = new mongoose.Schema({
  userEmail: { type: String, required: true, lowercase: true, trim: true },
  sourceText: { type: String, required: true, maxlength: 30000 },
  readingLevel: {
    type: String,
    required: true,
    enum: ["beginner", "intermediate", "advanced"]
  },
  translationLanguage: {
    type: String,
    required: true,
    enum: ["none", "English", "Hindi", "Odia", "Sanskrit", "Punjabi", "Urdu"]
  },
  result: { type: resultSchema, required: true }
}, { timestamps: true });

analysisHistorySchema.index({ userEmail: 1, createdAt: -1 });

const AnalysisHistory = mongoose.models.AnalysisHistory ||
  mongoose.model("AnalysisHistory", analysisHistorySchema);

let connectionPromise;

async function connectToDatabase() {
  const uri = typeof process.env.MONGODB_URI === "string"
    ? process.env.MONGODB_URI.trim()
    : "";

  if (!uri) {
    const error = new Error("Analysis history is unavailable. Configure MONGODB_URI.");
    error.status = 503;
    throw error;
  }

  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000
    }).then(() => undefined).catch((cause) => {
      connectionPromise = null;
      const error = new Error("Could not connect to MongoDB for analysis history.");
      error.status = 503;
      error.cause = cause;
      throw error;
    });
  }

  await connectionPromise;
}

async function createForUser(userEmail, record) {
  await connectToDatabase();
  return AnalysisHistory.create({ ...record, userEmail });
}

async function listForUser(userEmail) {
  await connectToDatabase();
  return AnalysisHistory.find({ userEmail })
    .sort({ createdAt: -1 })
    .limit(50)
    .select("result.title readingLevel translationLanguage createdAt")
    .lean();
}

async function findForUser(id, userEmail) {
  await connectToDatabase();
  return AnalysisHistory.findOne({ _id: id, userEmail }).lean();
}

async function deleteForUser(id, userEmail) {
  await connectToDatabase();
  const result = await AnalysisHistory.deleteOne({ _id: id, userEmail });
  return result.deletedCount === 1;
}

module.exports = {
  createForUser,
  listForUser,
  findForUser,
  deleteForUser
};
