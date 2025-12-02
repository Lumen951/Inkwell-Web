import { generateText } from 'ai';
import { google } from '@ai-sdk/google';
import OpenAI from 'openai';
import { getMutagens, getThreePartiesFourAreas } from '@/lib/ziwei-rules';
import { RagClient } from '@/lib/rag-client';

export const maxDuration = 30;

const openai = new OpenAI({
    baseURL: 'https://api.deepseek.com',
    apiKey: process.env.DEEPSEEK_API_KEY,
});

export async function POST(req: Request) {
    try {
        const { palaceName, palaceIndex, allPalaces, stars, decadal, context, language } = await req.json();

        if (!palaceName || !stars) {
            return Response.json({ error: 'Missing palace data' }, { status: 400 });
        }

        // Advanced Analysis Preparation
        let advancedContext = '';
        let mutagenInfo = '';

        if (allPalaces && typeof palaceIndex === 'number') {
            const { self, opposite, triad1, triad2 } = getThreePartiesFourAreas(palaceIndex, allPalaces);

            // Helper to format stars
            const fmt = (p: any) => {
                if (!p) return 'Unknown';
                const majors = p.majorStars.map((s: any) => `${s.name}(${s.brightness})`).join('、');
                return majors || 'No Major Stars';
            };

            advancedContext = `
    Three Parties and Four Areas (三方四正):
    - Core (本宫 - ${self.name}): ${fmt(self)}
    - Opposite (对宫 - ${opposite.name}): ${fmt(opposite)}
    - Triad 1 (三方 - ${triad1.name}): ${fmt(triad1)}
    - Triad 2 (三方 - ${triad2.name}): ${fmt(triad2)}
        `;

            // Mutagen Logic
            const stem = self.heavenlyStem;
            const mutagens = getMutagens(stem);
            mutagenInfo = `
    Palace Stem (宫干): ${stem}
    Mutagen Flow (四化): ${mutagens}
    Instruction: Analyze if these transforming stars appear in the Three Parties.
        `;
        }

        // Format stars for prompt (Basic)
        const majorStars = stars.majorStars.map((s: any) => `${s.name}(${s.brightness}${s.mutagen ? ',' + s.mutagen : ''})`).join('、');
        const minorStars = stars.minorStars.map((s: any) => `${s.name}(${s.brightness || '-'})`).join('、');
        const adjectiveStars = stars.adjectiveStars.map((s: any) => s.name).join('、');

        // RAG Context Retrieval
        let ragContext = '';
        try {
            const query = `紫微斗数 ${palaceName} ${majorStars} ${minorStars}`;
            console.log(`Fetching RAG context for: ${query}`);
            ragContext = await RagClient.searchContext(query);
        } catch (e) {
            console.error('RAG retrieval failed', e);
        }

        const langInstruction = language === 'en'
            ? "IMPORTANT: Output the entire report in English. Translate Ziwei terms where appropriate but keep the original Chinese term in brackets, e.g., 'Life Palace (命宫)'."
            : "IMPORTANT: Output the report in Chinese (Simplified).";

        const prompt = `
    You are a Ziwei Dou Shu Master. Perform a deep analysis of the **${palaceName}**.
    
    ## 1. The Core (本宫)
    - Major Stars: ${majorStars || 'None'}
    - Minor Stars: ${minorStars || 'None'}
    - Adjective Stars: ${adjectiveStars || 'None'}
    - Decadal Range: ${decadal?.range?.[0]}-${decadal?.range?.[1]}
    
    ## 2. Advanced Structure (三方四正 & 宫干四化)
    ${advancedContext || 'Data not available'}
    ${mutagenInfo || ''}
    
    ## 3. Ancient Wisdom (RAG Context)
    ${ragContext || 'No ancient texts found.'}

    ## 4. Global Context
    ${context || 'No context provided'}
    
    ## Instructions
    1. **Analyze the Core**: Interpret the main stars in ${palaceName}.
    2. **Integrate the Mirror**: How does the Opposite Palace (${advancedContext ? 'see above' : 'unknown'}) influence this aspect?
    3. **Apply Mutagens**: The Palace Stem is **${allPalaces?.[palaceIndex]?.heavenlyStem || 'Unknown'}**. Explain the impact of the "Flying Mutagens" (四化) listed above.
    4. **Reference Ancient Texts**: Use the "Ancient Wisdom" section to add depth and authority to your interpretation. Quote relevant parts if applicable.
    5. **Language**: ${langInstruction}
    
    Keep the report mystical, insightful, and concise (under 200 words). Use Markdown.
    最后用中文回答我
    `;

        let reportText = '';

        // 1. Try Gemini
        if (process.env.GEMINI_API_KEY) {
            try {
                console.log('Attempting generation with Gemini...');
                const { text } = await generateText({
                    model: google('gemini-3-pro-preview'),
                    prompt: prompt,
                });
                reportText = text;
            } catch (e) {
                console.error('Gemini generation failed, falling back to DeepSeek:', e);
            }
        }

        // 2. Fallback to DeepSeek
        if (!reportText && process.env.DEEPSEEK_API_KEY) {
            try {
                console.log('Attempting generation with DeepSeek...');
                const completion = await openai.chat.completions.create({
                    messages: [{ role: 'user', content: prompt }],
                    model: 'deepseek-chat',
                });
                reportText = completion.choices[0].message.content || '';
            } catch (e) {
                console.error('DeepSeek generation failed:', e);
            }
        }

        if (!reportText) {
            return Response.json({
                report: `(Mock Report for ${palaceName}) \n\n The stars ${majorStars} indicate... (Add Valid API Key for real analysis)`
            });
        }

        return Response.json({ report: reportText });

    } catch (error) {
        console.error('Palace analysis failed:', error);
        return Response.json({ error: 'Analysis failed' }, { status: 500 });
    }
}
