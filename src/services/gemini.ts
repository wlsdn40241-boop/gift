import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

export async function analyzeSelfIntroduction(company: string, jobRole: string, question: string, content: string) {
  const prompt = `
    당신은 취업 컨설턴트입니다. 다음 자기소개서 내용을 분석하고 개선점을 제안해주세요.
    
    회사: ${company}
    직무: ${jobRole}
    문항: ${question}
    내용: ${content}
    
    분석 기준:
    1. 문항의 의도에 부합하는가?
    2. 직무 역량이 잘 드러나는가?
    3. 구체적인 성과나 사례가 포함되어 있는가?
    4. 문장이 매끄럽고 오타는 없는가?
    
    출력 형식:
    - [총평]: 전반적인 느낌과 강점/유약점
    - [개선 제안]: 구체적인 수정 방향. 특히 수정이 필요한 부분은 반드시 **[수정 필요: 내용]** 과 같이 강조(더블 아스테리스크)해주면 화면에 붉은색으로 표시됩니다.
    - [예시 문장]: 더 나은 표현 방식 제안
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    });
    return response.text;
  } catch (error) {
    console.error("Gemini API Error:", error);
    throw error;
  }
}

export async function generateDraft(company: string, jobRole: string, question: string, context: string) {
  const prompt = `
    당신은 전문 취업 컨설턴트입니다. 다음 정보를 바탕으로 500자 이내의 완성도 높은 자기소개서를 작성해주세요.
    만약 '기존 내용/키워드'에 이미 작성된 글이 있다면, 그 내용을 유지하며 전문적으로 다듬고(문장력 강화, 논리 구조 개선) 500자 이내로 요약/정리해주세요.
    
    회사: ${company}
    직무: ${jobRole}
    문항: ${question}
    기존 내용/키워드: ${context}
    
    조건:
    1. 반드시 500자 이내로 작성할 것 (공백 포함).
    2. 논리적이고 설득력 있는 문체(전문적인 어조)를 사용할 것.
    3. 성과 위주로 핵심이 잘 드러나도록 정리할 것.
    4. 불필요한 서술은 과감히 생략하고 직무 역량에 집중할 것.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    });
    return response.text;
  } catch (error) {
    console.error("Gemini API Error:", error);
    throw error;
  }
}

export async function mockInterview(content: string) {
  const prompt = `
    이 자기소개서를 바탕으로 면접관이 질문할 법한 예상 질문 3가지와 각 질문에 대한 답변 가이드를 작성해주세요.
    
    자기소개서 내용:
    ${content}
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    });
    return response.text;
  } catch (error) {
    console.error("Gemini API Error:", error);
    throw error;
  }
}
