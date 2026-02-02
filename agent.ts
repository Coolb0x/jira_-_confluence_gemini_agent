import { LlmAgent, FunctionTool, GOOGLE_SEARCH } from "@google/adk";
import { z } from "zod";

// 1. Define the URL Context Tool
// (Implemented as a FunctionTool since the direct import is not yet standard in the TS ADK)
const urlContextTool = new FunctionTool({
  name: "UrlContextTool",
  description: "Retrieves the text content from a provided URL.",
  parameters: z.object({
    url: z.string().describe("The URL of the webpage to fetch content from."),
  }),
  execute: async ({ url }) => {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        return { error: `Failed to fetch URL: ${response.statusText}` };
      }
      const text = await response.text();
      // Return a truncated version to avoid token limits if necessary,
      // or return the full text for the model to process.
      return { content: text.substring(0, 10000) };
    } catch (error: any) {
      return { error: `Error fetching URL: ${error.message}` };
    }
  },
});

// 2. Define the Google Search Agent
const myAgentGoogleSearchAgent = new LlmAgent({
  name: "My_Agent_google_search_agent",
  model: "gemini-2.5-flash",
  description: "Agent specialized in performing Google searches.",
  instruction: "Use the GoogleSearchTool to find information on the web.",
  tools: [GOOGLE_SEARCH],
});

// 3. Define the URL Context Agent
const myAgentUrlContextAgent = new LlmAgent({
  name: "My_Agent_url_context_agent",
  model: "gemini-2.5-flash",
  description: "Agent specialized in fetching content from URLs.",
  instruction: "Use the UrlContextTool to retrieve content from provided URLs.",
  tools: [urlContextTool],
});

// 4. Define the Root Agent
// In the TS ADK, we use the `subAgents` property to delegate tasks to other agents.
export const rootAgent = new LlmAgent({
  name: "My_Agent",
  model: "gemini-2.5-flash",
  description: "Agent to help interact with my data.",
  instruction: "You are a helpful assistant. Delegate tasks to your sub-agents when appropriate.",
  subAgents: [myAgentGoogleSearchAgent, myAgentUrlContextAgent],
});

// npx adk web
// To run the agent, use the command above in your terminal.
