const JUDGE0_URL = "https://ce.judge0.com/submissions?base64_encoded=false&wait=true";

export interface PistonResponse {
    language: string;
    version: string;
    run: {
        stdout: string;
        stderr: string;
        code: number;
        signal: string | null;
        output: string;
    };
}

// Map from internal names to Judge0 language IDs
const LANGUAGE_MAP: Record<string, { id: number; language: string; version: string }> = {
    python: { id: 71, language: "python", version: "3.8.1" }, // Judge0 Python 3
    javascript: { id: 93, language: "javascript", version: "18.15.0" }, // Node.js 18.15.0
    java: { id: 62, language: "java", version: "13.0.1" }, // OpenJDK 13
    cpp: { id: 54, language: "cpp", version: "9.2.0" }, // GCC 9.2.0
};

export async function executeCode(language: string, sourceCode: string): Promise<PistonResponse | null> {
    const langConfig = LANGUAGE_MAP[language];
    if (!langConfig) return null;

    try {
        const response = await fetch(JUDGE0_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                language_id: langConfig.id,
                source_code: sourceCode,
            }),
        });

        if (!response.ok) {
            throw new Error(`Judge0 API returned ${response.status}`);
        }

        const data = await response.json();
        
        // Map Judge0 response back to PistonResponse format
        return {
            language: langConfig.language,
            version: langConfig.version,
            run: {
                stdout: data.stdout || "",
                stderr: data.stderr || data.compile_output || "",
                code: data.status?.id === 3 ? 0 : 1, // 3 is Accepted in Judge0
                signal: null,
                output: (data.stdout || "") + (data.stderr || data.compile_output || ""),
            }
        };
    } catch (error) {
        console.error("Error executing code via Judge0:", error);
        return null;
    }
}
