import { GoogleGenAI, Type } from "@google/genai";
import { RoadStatus, SpeedViolation, TrafficAnalysisResult, Direction } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function analyzeTrafficVideos(videos: Record<Direction, string | null>): Promise<TrafficAnalysisResult> {
  const parts: any[] = [
    {
      text: `Analyze the provided traffic feeds for an intersection (Directions: North, South, East, West).
      
      RULES FOR ANALYSIS:
      1. ONLY compute vehicle counts for directions where a Feed (Video or Image) has been provided in the input parts.
      2. If NO feed is provided for a specific direction, set its vehicleCount, vehiclesWent, and vehiclesLeft to 0 and its signalStatus to RED.
      3. CRITICAL SIGNAL PRIORITY: Strictly only ONE road can be GREEN at a time.
      4. PRIORITY: The direction with the highest vehicle count MUST be considered for the first GREEN cycle.
      5. FAIRNESS: If multiple roads have vehicles, provide a sequence. However, in this specific JSON response, pick the most urgent direction to be GREEN now.
      6. DURATION: For the GREEN road, predict a duration (15-60s) based on its vehicleCount.
      7. DEDUCTION: Calculate vehiclesWent (how many will clear) and vehiclesLeft (remainder).
      
      Return a complete list for all 4 directions in the JSON.`
    }
  ];

  // Add video or image parts that are present
  (Object.keys(videos) as Direction[]).forEach(dir => {
    const data = videos[dir];
    if (data) {
      parts.push({ text: `Feed for ${dir}:` });
      // Determine if it's an image or video based on the base64 prefix if possible, 
      // but for simplicity we'll assume the caller passes the right mimeType or we infer it.
      // Actually, we'll just check if it likely looks like an image or video.
      const isImage = data.startsWith("data:image") || !data.startsWith("data:video"); 
      const mimeType = isImage ? "image/jpeg" : "video/mp4";
      const cleanData = data.includes("base64,") ? data.split("base64,")[1] : data;

      parts.push({
        inlineData: {
          mimeType: mimeType,
          data: cleanData,
        },
      });
    }
  });

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [{ parts }],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          roads: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                direction: { type: Type.STRING, enum: ["North", "South", "East", "West"] },
                vehicleCount: { type: Type.NUMBER },
                capacity: { type: Type.NUMBER },
                suggestedClearance: { type: Type.NUMBER },
                vehiclesWent: { type: Type.NUMBER },
                vehiclesLeft: { type: Type.NUMBER },
                predictedDuration: { type: Type.NUMBER },
                congestionLevel: { type: Type.STRING, enum: ["Low", "Medium", "High", "Critical"] },
                signalStatus: { type: Type.STRING, enum: ["RED", "YELLOW", "GREEN"] },
              },
              required: ["direction", "vehicleCount", "capacity", "suggestedClearance", "vehiclesWent", "vehiclesLeft", "predictedDuration", "congestionLevel", "signalStatus"],
            },
          },
          violations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                timestamp: { type: Type.STRING },
                plateNumber: { type: Type.STRING },
                vehicleType: { type: Type.STRING },
                speed: { type: Type.NUMBER },
                direction: { type: Type.STRING },
              },
              required: ["id", "timestamp", "plateNumber", "vehicleType", "speed", "direction"],
            },
          },
          summary: { type: Type.STRING },
          health: {
            type: Type.OBJECT,
            properties: {
              countingAccuracy: { type: Type.NUMBER },
              detectionRate: { type: Type.NUMBER },
              predictionConfidence: { type: Type.NUMBER },
            },
            required: ["countingAccuracy", "detectionRate", "predictionConfidence"],
          },
        },
        required: ["roads", "violations", "summary", "health"],
      },
    },
  });

  try {
    return JSON.parse(response.text || "{}") as TrafficAnalysisResult;
  } catch (error) {
    console.error("Failed to parse AI response:", error);
    throw new Error("Invalid response format from AI analysis");
  }
}
