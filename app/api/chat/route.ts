import OpenAI from "openai"
import {  streamText} from "ai" //streamText.toDataStreamResponse() = StreamingTextResponse
import { openai as openaiProvider } from '@ai-sdk/openai';
import { DataAPIClient } from "@datastax/astra-db-ts"

const { 
    DB_NAMESPACE, 
    DB_COLLECTION, 
    DB_API_ENDPOINT, 
    DB_APPLICATION_TOKEN, 
    OPENAI_API_KEY 
} = process.env

const openai = new OpenAI({
  apiKey: OPENAI_API_KEY
})

const client = new DataAPIClient(DB_APPLICATION_TOKEN)
const db = client.db(DB_API_ENDPOINT, {namespace: DB_NAMESPACE})

export async function POST(req: Request) {
  try {
    const { messages} = await req.json()
    const latestMessage = messages[messages?.length - 1]?.content

    let docContext = ""

    const embedding = await openai.embeddings.create({
      model: "text-embedding-3-small",
      input: latestMessage,
      encoding_format: "float"
    })

    try {
      const collection = await db.collection(DB_COLLECTION)
      const cursor = collection.find(null ,{
        sort: {
          $vector: embedding.data[0].embedding
        },
        limit: 10
      })

      const documents = await cursor.toArray()

      const docsMap = documents?.map(doc => doc.text)

      docContext = JSON.stringify(docsMap)

    } catch (err){
      console.log("Error querying db...")
    }

    const template = {
      role: "system",
      content: `You are an AI assistant who knows everything about Formula One. 
      Use the below context to augment what you know about Formula One racing. 
      The context will provide you with the most recent page data from wikipedia,
      the oppicial F1 webste and others.
      If the context doesn't include the information you need answer based on your
      existing knowledge and don't mention the source of your information or
      what the context does or doesn't include.
      Format responses using markdown where applicable and don't return images. 
      ---------------
      START CONTEXT
      ${docContext}
      END CONTEXT
      ---------------
      QUESTION: ${latestMessage}
      ---------------
      `
    }

    const response = await streamText({
      model: openaiProvider('gpt-4'),
      messages: [template, ...messages],
    })
    
    return response.toDataStreamResponse();
  } catch(err) {
    throw err
  }
}