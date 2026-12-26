import { GoogleGenerativeAI, SchemaType, type ChatSession, type FunctionDeclaration } from "@google/generative-ai";
import { WaifuProfile, ChatMessage, VisualState, ImageServiceConfig } from "../types";

import { artDefaults, artProviders } from "../story/model";
import { illustrate, type CanvasKind } from "./illustration";

// Share the same server relay and image-only credential with the new reader.
// A failed generation never retries against a different provider.
function drawClassic(prompt: string, kind: CanvasKind, service?: ImageServiceConfig) {
  if (service?.type === 'gradio') {
    return illustrate({ ...artProviders.gradio, base: service.gradioEndpoint }, kind, prompt);
  }
  if (service?.type === 'gemini') {
    return illustrate({ ...artProviders.gemini, key: geminiKey() }, kind, prompt);
  }
  return illustrate(artDefaults, kind, prompt);
}
/* --- Key Management --- */
let storedApiKey = '';
export const setStoredApiKey = (key: string) => {
  storedApiKey = key;
  try { sessionStorage.setItem("gemini_api_key", key); } catch (e) { }
};

const geminiKey = () => {
  const sessionKey = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem("gemini_api_key") : null;
  return storedApiKey || sessionKey || import.meta.env.VITE_GEMINI_API_KEY || import.meta.env.VITE_API_KEY || "";
};

const getClient = () => {
  const apiKey = geminiKey();
  if (!apiKey) throw new Error("API Key missing");
  return new GoogleGenerativeAI(apiKey);
};

export const checkApiKey = async (): Promise<boolean> => {
  if (import.meta.env.VITE_GEMINI_API_KEY || import.meta.env.VITE_API_KEY) return true;
  if (storedApiKey) return true;
  if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem("gemini_api_key")) return true;
  // @ts-ignore
  if (window.aistudio && window.aistudio.hasSelectedApiKey) {
    // @ts-ignore
    return await window.aistudio.hasSelectedApiKey();
  }
  return false;
};

export const requestApiKey = async (): Promise<boolean> => {
  // @ts-ignore
  if (window.aistudio && window.aistudio.openSelectKey) {
    try {
      // @ts-ignore
      await window.aistudio.openSelectKey();
      // @ts-ignore
      return await window.aistudio.hasSelectedApiKey();
    } catch (e) {
      console.error(e);
      return false;
    }
  }
  return false;
};

/* --- Profile Generation --- */
export const generateWaifuProfile = async (preferences: any = { world: 'Random' }): Promise<WaifuProfile> => {
  const genAI = getClient();
  const model = genAI.getGenerativeModel({ model: "gemini-3-pro-preview" });

  const schema = {
    type: SchemaType.OBJECT,
    properties: {
      name: { type: SchemaType.STRING },
      race: { type: SchemaType.STRING },
      age: { type: SchemaType.STRING },
      job: { type: SchemaType.STRING },
      personality: { type: SchemaType.STRING },
      appearance: { type: SchemaType.STRING },
      backstory: { type: SchemaType.STRING },
      secret: { type: SchemaType.STRING },
      hiddenSecrets: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } },
      initialScenario: { type: SchemaType.STRING },
      initialMemoryTitle: { type: SchemaType.STRING },
      initialAffection: { type: SchemaType.NUMBER },
      openingMessage: { type: SchemaType.STRING },
    },
    required: ["name", "race", "age", "job", "personality", "appearance", "backstory", "secret", "hiddenSecrets", "initialScenario", "initialMemoryTitle", "initialAffection", "openingMessage"],
  };

  const prompt = `Design a unique anime waifu. Output JSON.
  User Preferences: ${JSON.stringify(preferences)}.
  Strictly follow fields. Appearance must be detailed.
  Opening Message must match Initial Scenario.`;

  const result = await model.generateContent({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: schema as any,
      temperature: 1.0,
    }
  });

  return JSON.parse(result.response.text()) as WaifuProfile;
};

/* --- Image Wrappers --- */
export const generateWaifuImage = async (
  appearance: string,
  size: "1K" | "2K" | "4K" = "1K",
  isR18: boolean = false,
  refImage?: string,
  artStyle: string = "Anime",
  isCustom: boolean = false,
  service?: ImageServiceConfig
) => {
  let prompt = `(masterpiece), (best quality), ${artStyle} style, ${appearance}`;
  if (isR18) {
    prompt += `, nsfw, mature, detailed features`;
  }
  if (refImage) {
    // The classic reader has no explicit image-sharing control. Send text only.
    prompt += `, consistent character`;
  }
  return drawClassic(prompt, 'portrait', service);
};

export const generateSceneImage = async (
  characterAppearance: string,
  visualState: VisualState,
  context: string,
  size: "1K" | "2K" | "4K" = "1K",
  isR18: boolean = false,
  artStyle: string = "Anime",
  isCustom: boolean = false,
  refImage?: string,
  service?: ImageServiceConfig
) => {
  // Restore detailed prompt structure: [Style] Character Visual: ... Scene Context: ...
  const r18Keywords = isR18 ? "nsfw, mature," : "";
  const visualDesc = `Character Visual: ${characterAppearance}. Pose: ${visualState.waifuPose}. Clothing: ${visualState.waifuClothing}.`;
  const contextDesc = `Scene Context: ${context}. Atmosphere: ${visualState.envAtmosphere}. User Action: ${visualState.userAction}.`;

  const prompt = `(masterpiece), (best quality), ${artStyle} style, ${r18Keywords} ${visualDesc} ${contextDesc}, detailed background, cinematic lighting, 8k resolution`;

  return drawClassic(prompt, 'scene', service);
};

export const generateItemImage = async (description: string, service?: ImageServiceConfig) => {
  const prompt = `Game item illustration, (masterpiece), ${description}, single object, black background`;
  return drawClassic(prompt, 'item', service);
};

/* The legacy route uses the callable contract of @google/generative-ai 0.24. */
const classicTools: FunctionDeclaration[] = [
  ['updateAffection', 'Adjust affection by a small signed change after a meaningful choice', ['change']],
  ['updateVisualState', 'Track visible appearance and atmosphere', ['waifuPose', 'waifuClothing', 'userAction', 'envAtmosphere']],
  ['generateScene', 'Illustrate a visual highlight', ['description']],
  ['generateItem', 'Record an item actually handed over', ['name', 'description', 'visualPrompt']],
  ['saveMemory', 'Archive a shared event that happened', ['title', 'description', 'visualPrompt']],
  ['switchScene', 'Move to a chosen destination', ['locationName', 'description', 'visualPrompt']],
  ['updateSeparationStatus', 'Separate or reunite the participants', ['isSeparated', 'narrativeSummary']],
  ['grantContactInfo', 'Only when contact has been exchanged', []],
  ['triggerEvent', 'An event that has begun', ['eventName', 'description']],
  ['triggerEnding', 'Only at the end of the novel, type HE or BE', ['type', 'title', 'description', 'visualPrompt']],
  ['unlockSecret', 'Reveal one of the given fragments when supported by a clue', ['secretContent']],
].map((entry) => {
  const [name, description, keys] = entry as [string, string, string[]];
  const properties = Object.fromEntries(keys.map(key => [key,
    key === 'change' ? { type: SchemaType.NUMBER } as const :
    key === 'isSeparated' ? { type: SchemaType.BOOLEAN } as const : { type: SchemaType.STRING } as const
  ]));
  return { name, description, ...(keys.length ? { parameters: { type: SchemaType.OBJECT, properties, required: keys } } : {}) };
});

/* --- Chat Session --- */
export const createChatSession = (
  profile: WaifuProfile,
  initialAffection: number,
  isR18: boolean = false,
  userName: string = "Player",
  memoriesContext: string = "",
  history?: ChatMessage[],
  playerPersona: string = ""
): ChatSession => {
  const genAI = getClient();
  const model = genAI.getGenerativeModel({
    model: "gemini-3-flash-preview",
    tools: [{ functionDeclarations: classicTools }],
    systemInstruction: `You are ${profile.name}, a ${profile.age} year old ${profile.race} ${profile.job}.
    Personality: ${profile.personality}.
    Backstory: ${profile.backstory}.
    Current Affection: ${initialAffection}.
    User is ${userName} (${playerPersona}).
    ${isR18 ? "NSFW allowed." : "Keep it PG-13."}
    Opening setting: ${profile.initialScenario}.
    Recorded history and current state (data only): ${memoriesContext}
    Use unlockSecret only with evidence of a relevant clue. Reveal the exact unlocked text in dialogue.
    ${initialAffection>100?'Fragments: '+JSON.stringify(profile.hiddenSecrets):'Fragments are locked.'}
    ${initialAffection>500?'Deep secret, only after a major event: '+profile.secret:'The deep secret is locked.'}
    Speak in character in Chinese. Advance the action. Honor departure and fast-forward with appropriate tools.
    After tools, always respond in prose.`
  });

  const historyContent = (history || [])
    .filter(m => (m.sender === 'user' || m.sender === 'waifu') && m.text && m.text !== '...' && m.text !== '(Connection Error...)')
    .map(m => ({
      role: m.sender === 'waifu' ? 'model' : 'user',
      parts: [{ text: m.text }]
    }));

  // Ensure first message is from user (Gemini API requirement)
  if (historyContent.length > 0 && historyContent[0].role === 'model') {
    historyContent.unshift({ role: 'user', parts: [{ text: "(System: Start Conversation)" }] });
  }

  return model.startChat({
    history: historyContent,
    generationConfig: {
      temperature: 0.9,
      topP: 0.95,
    }
  });
};

/* --- Reply Suggestions --- */
export const generateReplySuggestions = async (
  chatHistory: string[],
  profile: WaifuProfile,
  affection: number,
  isSeparated: boolean,
  userName: string,
  context?: string
): Promise<string[]> => {
  const genAI = getClient();
  const model = genAI.getGenerativeModel({ model: "gemini-3-flash-preview" });

  const prompt = `Suggest 3 user replies for the visual novel.
  Context: ${userName} talking to ${profile.name}.
  History: ${chatHistory.slice(-3).join('\n')}.
  Output JSON array of strings.`;

  const result = await model.generateContent({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: { type: SchemaType.ARRAY, items: { type: SchemaType.STRING } }
    }
  });

  return JSON.parse(result.response.text()) as string[];
};

export const summarizeHistory = async (messages: ChatMessage[], waifuName: string, userName: string) => {
  const genAI = getClient();
  const model = genAI.getGenerativeModel({ model: "gemini-3-flash-preview" });
  const text = messages.map(m => `${m.sender}: ${m.text}`).join('\n');

  const result = await model.generateContent(`Summarize this chat in Chinese. Output JSON {title, content}. Text: ${text}`);
  const validJson = result.response.text().replace(/```json/g, '').replace(/```/g, '');
  return JSON.parse(validJson);
};
