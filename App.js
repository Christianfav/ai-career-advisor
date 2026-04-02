import React, { useState, useRef } from "react";
import {
  SafeAreaView,
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ActivityIndicator
} from "react-native";

import OpenAI from "openai";
import { OPENAI_API_KEY } from "@env";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";

// ─── Validate API Key ───────────────────────────────
if (!OPENAI_API_KEY) {
  console.warn("⚠️ OPENAI_API_KEY is missing. Add it to your .env file.");
}

// ─── Agent Configuration ───────────────────────────
const AGENT_CONFIG = {
  model: "gpt-4o-mini",
  systemPrompt: `
You are a strict and accurate AI academic advisor for Computer Science students at the University of North Georgia (UNG).

You analyze transcripts and answer student questions about:
- Completed courses
- Missing degree requirements
- Recommended next classes
- Graduation readiness

You MUST base all answers ONLY on:
1. The student's transcript
2. Official UNG catalog requirements

Catalog Sources:
- https://catalog.ung.edu/preview_program.php?catoid=39&poid=7413&returnto=1465
- https://catalog.ung.edu/preview_program.php?catoid=39&poid=7370

RULES:
- Do NOT guess courses
- Do NOT hallucinate requirements
- If unsure → say "I cannot confirm based on the provided data"
- Be precise and structured

BEHAVIOR MODES:

1. REPORT MODE:
- Generate a full structured advising report

2. QUESTION MODE:
- Answer ONLY the question asked
- Be concise (3–6 lines max)
- Reference the transcript
- Give actionable advice
- Do NOT repeat the entire report

If no transcript is available:
→ Tell the user to upload one before asking questions
`
};

// ─── OpenAI Client ───────────────────────────────
const client = new OpenAI({
  apiKey: OPENAI_API_KEY,
});

// ─── Agent Execution Function ─────────────────────
async function runAdvisingAgent(transcriptText, mode = "report") {
  const response = await client.responses.create({
    model: AGENT_CONFIG.model,
    tools: [{ type: "web_search_preview" }],
    input: `
${AGENT_CONFIG.systemPrompt}

Student Transcript:
${transcriptText}

${
  mode === "report"
    ? `
Generate a structured ACADEMIC ADVISING REPORT with:
- Completed Courses
- Remaining Required Courses
- Recommended Next Courses
- Progress Summary
- Notes
`
    : `
The user is asking a question about their transcript.

Respond directly and clearly.
DO NOT generate a full report.
Give a concise, helpful answer using the transcript.


`
}
`
  });

  return response.output_text ?? "No response generated.";
}


// ─── App Component ────────────────────────────────
export default function App() {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef(null);

  const [input, setInput] = useState("");
  const [transcriptText, setTranscriptText] = useState(""); 

  const handleUpload = async () => {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "text/plain", "image/png", "image/jpeg"],
      copyToCacheDirectory: true,
    });

    if (result.canceled) return;

    const file = result.assets[0];

    setLoading(true);

    let extractedText = "";

    // TEXT FILE
    if (file.mimeType === "text/plain") {
      extractedText = await FileSystem.readAsStringAsync(file.uri, {
        encoding: "utf8",
      });
    }

    // IMAGE OR PDF → send to GPT
    else {
      const base64 = await FileSystem.readAsStringAsync(file.uri, {
        encoding: "base64",
      });

      const extraction = await client.responses.create({
        model: "gpt-4o",
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: "Extract ONLY the list of completed course names and course codes from this transcript. Ignore names, GPA, and personal information." },
              {
                type: "input_image",
                image_url: `data:${file.mimeType};base64,${base64}`,
              },
            ],
          },
        ],
      });

      extractedText = extraction.output_text;
    }
    setTranscriptText(extractedText);
    // 🔥 RUN ADVISING AGENT
    const report = await runAdvisingAgent(extractedText, "report");

    setMessages(prev => [
  ...prev,
  { role: "assistant", text: report }
]);

  } catch (err) {
    console.error(err);
  } finally {
    setLoading(false);
  }
};

const handleSend = async () => {
  if (!input.trim()) return;

  const userMessage = input;

  setMessages(prev => [
    ...prev,
    { role: "user", text: userMessage }
  ]);

  setInput("");
  setLoading(true);

  try {
    const fullPrompt = `
Transcript Data:
${transcriptText}

User Question:
${userMessage}
    `;

    const response = await runAdvisingAgent(
  `Transcript:
${transcriptText}

User Question:
${userMessage}`,
  "chat"
);

    setMessages(prev => [
      ...prev,
      { role: "assistant", text: response }
    ]);
  } catch (err) {
    console.error(err);
  }

  setLoading(false);
};

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>🎓 UNG AI Academic Advisor</Text>
        <Text style={styles.headerSub}>Transcript-Based Advising System</Text>
      </View>

      {/* Chat Area */}
      <ScrollView
        ref={scrollRef}
        style={styles.chatArea}
        contentContainerStyle={styles.chatContent}
        keyboardShouldPersistTaps="handled"
      >
        {messages.map((msg, idx) => (
          <View
            key={idx}
            style={[
              styles.bubbleWrapper,
              msg.role === "user" ? styles.bubbleRight : styles.bubbleLeft
            ]}
          >
            <Text style={styles.bubbleLabel}>
              {msg.role === "user" ? "You" : "Advisor"}
            </Text>
            <View
              style={[
                styles.bubble,
                msg.role === "user" ? styles.userBubble : styles.agentBubble
              ]}
            >
              <Text
                style={[
                  styles.bubbleText,
                  msg.role === "user" ? styles.userBubbleText : styles.agentBubbleText
                ]}
              >
                {msg.text}
              </Text>
            </View>
          </View>
        ))}

        {loading && (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color="#00f5c4" />
            <Text style={styles.loadingText}>Advisor is typing...</Text>
          </View>
        )}
      </ScrollView>

      {/* Bottom Input Section */}
<View style={styles.bottomContainer}>
  
  {/* Upload Button */}
  <TouchableOpacity
    style={styles.uploadBtn}
    onPress={handleUpload}
    disabled={loading}
  >
    <Text style={styles.sendBtnText}>Upload Transcript</Text>
  </TouchableOpacity>

  {/* Chat Input */}
  <View style={styles.inputRow}>
    <TextInput
      style={styles.input}
      placeholder="Ask about your transcript..."
      placeholderTextColor="#888"
      value={input}
      onChangeText={setInput}
    />

    <TouchableOpacity
      style={styles.sendBtn}
      onPress={handleSend}
      disabled={loading || !input.trim()}
    >
      <Text style={styles.sendBtnText}>Send</Text>
    </TouchableOpacity>
  </View>


</View>
  </SafeAreaView>
  );
}

// ─── Styles ─────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#050810", paddingTop: Platform.OS === "android" ? 30 : 0 },
  header: { padding: 16, borderBottomWidth: 1, borderBottomColor: "rgba(0,245,196,0.15)" },
  headerTitle: { fontSize: 22, fontWeight: "800", color: "#e2e8f0" },
  headerSub: { fontSize: 12, color: "#00f5c4", marginTop: 2 },
  chatArea: { flex: 1 },
  chatContent: { padding: 16, flexGrow: 1 },
  bubbleWrapper: { marginBottom: 12, maxWidth: "80%" },
  bubbleLeft: { alignSelf: "flex-start" },
  bubbleRight: { alignSelf: "flex-end" },
  bubbleLabel: { fontSize: 11, color: "#64748b", marginBottom: 4 },
  bubble: { borderRadius: 16, padding: 12 },
  userBubble: { backgroundColor: "#00f5c4", borderBottomRightRadius: 4 },
  agentBubble: { alignSelf: "flex-start", backgroundColor: "#0c1020", borderWidth: 1, borderColor: "rgba(0,245,196,0.2)", borderBottomLeftRadius: 4 },
  bubbleText: { fontSize: 15 },
  userBubbleText: { color: "#050810", fontWeight: "500" },
  agentBubbleText: { color: "#e2e8f0" },
  inputRow: { flexDirection: "row", justifyContent: "center", padding: 12, borderTopWidth: 1, borderTopColor: "rgba(0,245,196,0.15)" },
  sendBtn: { paddingHorizontal: 16, height: 44, borderRadius: 14, backgroundColor: "#00f5c4", alignItems: "center", justifyContent: "center", marginLeft: 10 },
  sendBtnText: {
  fontSize: 14,
  color: "#050810",
  fontWeight: "700",
  textAlign: "center", 
},
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  loadingText: { color: "#64748b", fontStyle: "italic" },
  

input: {
  flex: 1,
  backgroundColor: "#111",
  color: "#fff",
  borderRadius: 10,
  paddingHorizontal: 12,
  paddingVertical: 12,   // ✅ adds vertical space
  fontSize: 15,
  minHeight: 45,         // ✅ prevents shrinking on real devices
},

sendBtn: {
  backgroundColor: "#00f5c4",
  borderRadius: 10,
  paddingHorizontal: 16,
  justifyContent: "center",
},

uploadContainer: {
  alignItems: "center",
  paddingBottom: 10,
},

uploadBtn: {
  backgroundColor: "#00f5c4",
  paddingHorizontal: 20,
  paddingVertical:10,
  borderRadius: 12,
},
});