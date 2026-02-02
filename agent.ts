import { LlmAgent, FunctionTool, GOOGLE_SEARCH } from "@google/adk";
import { z } from "zod";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// npx adk web
// To run the agent, use the command above in your terminal.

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

/**
 * Helper to connect to an MCP server and convert its tools to ADK format.
 */
async function loadMcpTools() {
  // 1. Configure the Transport (Docker Command)
  // We map the environment variables so Docker can inherit them
  const transport = new StdioClientTransport({
    command: "docker",
    args: [
      "run",
      "-i", // Interactive (required for MCP stdio)
      "--rm", // Remove container after exit
      "-e",
      `JIRA_URL=${process.env.JIRA_URL}`,
      "-e",
      `JIRA_USERNAME=${process.env.JIRA_USERNAME}`,
      "-e",
      `JIRA_API_TOKEN=${process.env.JIRA_API_TOKEN}`,
      "-e",
      `CONFLUENCE_USERNAME=${process.env.CONFLUENCE_USERNAME}`,
      "-e",
      `CONFLUENCE_API_TOKEN=${process.env.CONFLUENCE_API_TOKEN}`,
      "-e",
      `CONFLUENCE_URL=${process.env.CONFLUENCE_URL}`,
      "mcp/atlassian", // The image name
    ],
    // Ensure the Node process environment is passed to the spawn command
    env: process.env as Record<string, string>,
  });

  // 2. Initialize the MCP Client
  const client = new Client({ name: "adk-atlassian-client", version: "1.0.0" }, { capabilities: {} });

  // 3. Connect and List Tools
  await client.connect(transport);
  const mcpList = await client.listTools();

  // 4. Convert to ADK FunctionTools
  return mcpList.tools.map(tool => {
    return new FunctionTool({
      name: tool.name,
      description: tool.description || "",
      // MCP schemas are compatible with Zod/JSON schema used by ADK
      parameters: tool.inputSchema as any,
      execute: async params => {
        // When the agent calls this tool, we forward it to the MCP server
        const result = await client.callTool({
          name: tool.name,
          arguments: params as { [key: string]: unknown },
        });
        return { content: result };
      },
    });
  });
}

// ... Initialize Atlassian Agent with MCP Tools ...
// Create a placeholder that will be populated with tools once MCP loads
const atlassianAgentPlaceholder = new LlmAgent({
  name: "Atlassian_Agent",
  model: "gemini-2.5-flash",
  description: "Agent that can interact with Jira and Confluence.",
  instruction: "Use the available tools to manage Jira tickets and search Confluence.",
  tools: [], // Will be populated async
});

// 4. Define and export the Root Agent with all sub-agents
// In the TS ADK, we use the `subAgents` property to delegate tasks to other agents.
export const agent = new LlmAgent({
  name: "My_Agent",
  model: "gemini-2.5-flash",
  description: "Agent to help interact with my data.",
  instruction: "You are a helpful assistant. Delegate tasks to your sub-agents when appropriate.",
  subAgents: [myAgentGoogleSearchAgent, myAgentUrlContextAgent, atlassianAgentPlaceholder],
});

// Load MCP tools asynchronously and update the Atlassian agent
(async () => {
  try {
    console.log("Connecting to Atlassian MCP via Docker...");
    const atlassianTools = await loadMcpTools();
    console.log(`Loaded ${atlassianTools.length} tools from Atlassian.`);

    // Update the atlassian agent with the loaded tools
    // Note: This replaces the placeholder with a fully initialized agent
    const atlassianAgent = new LlmAgent({
      name: "Atlassian_Agent",
      model: "gemini-2.5-flash",
      description: "Agent that can interact with Jira and Confluence.",
      instruction: "Use the available tools to manage Jira tickets and search Confluence.",
      tools: atlassianTools,
    });

    // Replace the placeholder in subAgents array
    const subAgents = (agent as any).subAgents;
    const index = subAgents.findIndex((a: any) => a.name === "Atlassian_Agent");
    if (index !== -1) {
      subAgents[index] = atlassianAgent;
    }

    console.log("Atlassian agent initialized successfully.");
    console.log("Root agent initialized successfully with all sub-agents.");
  } catch (err) {
    console.warn("Warning: Could not load Atlassian MCP tools. Continuing without them.", err);
  }
})();
