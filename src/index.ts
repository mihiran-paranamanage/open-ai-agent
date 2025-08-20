import OpenAI from 'openai';
import type { ChatCompletionMessageParam, ChatCompletionTool } from 'openai/resources/chat/completions';
import dotenv from 'dotenv';
import * as readline from 'readline';

dotenv.config();

const client = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});
const tools = [
    {
        type: 'function',
        function: {
            name: 'getCurrentWeather',
            description: 'Get the current weather in a given location',
            parameters: {
                type: 'object',
                properties: {
                    latitude: {
                        type: 'string',
                    },
                    longitude: {
                        type: 'string',
                    },
                },
                required: ['longitude', 'latitude'],
            },
        }
    },
    {
        type: 'function',
        function: {
            name: 'getLocation',
            description: 'Get the user\'s location based on their IP address',
            parameters: {
                type: 'object',
                properties: {},
            },
        }
    },
] as ChatCompletionTool[];
const messages = [
    {
        role: 'system',
        content:
            'You are a helpful assistant. Only use the functions you have been provided with.',
    },
] as ChatCompletionMessageParam[];

const availableTools: Record<string, (...args: any[]) => Promise<object>> = {
    getCurrentWeather,
    getLocation,
};

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
});
rl.question('> ', async (userInput) => {
    await startAgent(userInput);

    rl.close();
});

async function getLocation(): Promise<object> {
    const response = await fetch('https://ipapi.co/json/');

    return await response.json();
}

async function getCurrentWeather(latitude: string, longitude: string): Promise<object> {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&hourly=apparent_temperature`;
    const response = await fetch(url);

    return await response.json();
}

async function startAgent(userInput: string): Promise<void> {
    messages.push({
        role: 'user',
        content: userInput,
    });

    const response = await callAgent();

    console.log( '\n>', response);
}

async function callAgent(): Promise<string> {
    const response = await client.chat.completions.create({
        model: 'gpt-4',
        messages: messages,
        tools: tools,
    });

    const choice = response.choices[0];

    if (choice?.finish_reason === 'stop' && choice.message?.content) {
        messages.push(choice.message);

        return choice.message.content;
    }

    if (choice?.finish_reason === 'tool_calls' && choice.message?.tool_calls) {
        for (const toolCall of choice.message.tool_calls) {
            if (toolCall && toolCall.type === 'function' && 'function' in toolCall) {
                const functionName = toolCall.function.name;
                const functionToCall = availableTools[functionName as keyof typeof availableTools];

                if (functionToCall) {
                    const functionArgs = JSON.parse(toolCall.function.arguments);
                    const functionArgsArr = Object.values(functionArgs);

                    const functionResponse = await functionToCall.apply(null, functionArgsArr);

                    messages.push({
                        role: 'function',
                        name: functionName,
                        content: `The result of the last function was this: ${JSON.stringify(functionResponse)}`,
                    });

                    return await callAgent();
                }
            }
        }
    }

    throw new Error('No valid response from the agent');
}
