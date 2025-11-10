import { DataAPIClient } from "@datastax/astra-db-ts"
import { PuppeteerWebBaseLoader } from "@langchain/community/document_loaders/web/puppeteer"
import OpenAI from "openai"

import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters"

import "dotenv/config"
import { headers } from "next/headers"

type SimilarityMetric = "dot_product" | "cosine" | "euclidean"

const { DB_NAMESPACE, 
  DB_COLLECTION, 
  DB_API_ENDPOINT, 
  DB_APPLICATION_TOKEN, 
  OPENAI_API_KEY 
} = process.env

const openai = new OpenAI ({ apiKey: OPENAI_API_KEY })

const f1Data = [
  'https://en.wikipedia.org/wiki/Formula_One',
  "https://www.skysports.com/f1/news/12433/13117256/lewis-hamilton-says-move-to-ferrari-from-mercedes-doesnt-need-vindicating-amid-irritation-at-coverage#:~:text=Hamilton%20has%20been%20regularly%20asked,far%20stronger%20start%20than%20Mercedes.&text=%22I%20don't%20feel%20like,this%20weekend's%20Chinese%20Grand%20Prix.",
  'https://www.formula1.com/en/latest',
  'https://www.forbes.com/sites/brettknight/2024/12/10/formula-1s-highest-paid-drivers-2024/',
  'https://www.autosport.com/f1/news/history-of-female-f1-drivers-including-grand-prix-starters-and-test-drivers/10584871/',
  'https://en.wikipedia.org/wiki/2023_Formula_One_World_Championship',
  'https://en.wikipedia.org/wiki/2022_Formula_One_World_Championship#:~:text=Max%20Verstappen%20(pictured%20in%202017,championship%20early%20in%20the%20season.',
  'https://en.wikipedia.org/wiki/2024_Formula_One_World_Championship',
  'https://en.wikipedia.org/wiki/List_of_Formula_One_drivers',
  'https://www.formula1.com/en/racing/2025',
  'https://www.formula1.com/en/results/2025/races',
  'https://www.formula1.com/en/results/2024/races',
]

const client = new DataAPIClient(DB_APPLICATION_TOKEN)
const db = client.db(DB_API_ENDPOINT, { namespace: DB_NAMESPACE})

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 512,
  chunkOverlap: 100
})

const createCollection = async (similarityMetric: SimilarityMetric = "dot_product") => {
  const res = await db.createCollection(DB_COLLECTION, {
    vector: {
      dimension: 1536,
      metric: similarityMetric
    }
  })
  console.log(res)
}

const loadSampleData = async () => {
  const collection = await db.collection(DB_COLLECTION)
  for await ( const url of f1Data) {
    const content = await scrapePage(url)
    const chunks = await splitter.splitText(content)
    for await ( const chunk of chunks) {
      const embedding = await openai.embeddings.create({
        model: "text-embedding-3-small",
        input: chunk,
        encoding_format: "float"
      })
      const vector = embedding.data[0].embedding
       
      const res = await collection.insertOne({
        $vector: vector,
        text: chunk
      })
      console.log(res)
    }
  }
}

const scrapePage = async (url: string) => {
  const loader = new PuppeteerWebBaseLoader(url, {
    launchOptions: {
      headless: true
    },
    gotoOptions: {
      waitUntil: "domcontentloaded"
    },
    evaluate: async (page, browser) => {
      const result = await page.evaluate(() => document.body.innerHTML)
      await browser.close()
      return result
    }
  })
  return ( await loader.scrape())?.replace(/<[^>]*>?/gm, '' )
}

createCollection().then(() => loadSampleData())