
"use client";

import React, { useEffect, useRef } from 'react';
import { Card } from '@/components/ui/card';
import { Terminal } from 'lucide-react';

interface CodePreviewProps {
  code: string;
  language: string;
  output?: string; // For console output from Piston
  isWebLanguage?: boolean;
}

export function CodePreview({ code, language, output, isWebLanguage }: CodePreviewProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!isWebLanguage || !iframeRef.current) return;

    let content = "";

    // Determine what to wrap based on language
    let html = "";
    let css = "";
    let js = "";

    if (language === 'html') {
      html = code;
    } else if (language === 'css') {
      css = code;
      html = "<!-- CSS Preview -->";
    } else if (language === 'javascript') {
      js = code;
      html = "<!-- JS Preview - Check console if nothing renders -->";
    }

    content = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="UTF-8">
          <style>
            body { font-family: sans-serif; padding: 1rem; color: #333; height: 100vh; margin: 0; box-sizing: border-box; }
            ${css}
          </style>
        </head>
        <body>
          ${html}
          <script>
            try {
              ${js}
            } catch (err) {
              document.body.innerHTML += '<div style="color: red; margin-top: 10px; font-family: monospace;">Error: ' + err.message + '</div>';
            }
          </script>
        </body>
      </html>
    `;

    const doc = iframeRef.current.contentDocument;
    if (doc) {
      doc.open();
      doc.write(content);
      doc.close();
    }
  }, [code, language, isWebLanguage]);

  return (
    <Card className="w-full h-full min-h-[300px] border shadow-inner bg-[#1e1e1e] overflow-hidden flex flex-col">
      <div className="bg-[#252526] border-b border-[#333] px-3 py-1.5 flex justify-between items-center shrink-0">
        <div className="flex items-center gap-2">
          {isWebLanguage ? (
            <span className="text-[10px] font-bold text-[#8ba2b9] border border-[#8ba2b9]/30 px-1 rounded uppercase">Preview</span>
          ) : (
            <div className="flex items-center gap-1.5 text-[#cccccc]">
              <Terminal size={14} className="text-emerald-500" />
              <span className="text-xs font-medium uppercase">{language} Console</span>
            </div>
          )}
        </div>
        <div className="flex gap-1.5">
          <div className="w-2.5 h-2.5 rounded-full bg-[#ff5f56]" />
          <div className="w-2.5 h-2.5 rounded-full bg-[#ffbd2e]" />
          <div className="w-2.5 h-2.5 rounded-full bg-[#27c93f]" />
        </div>
      </div>

      <div className="flex-1 relative overflow-auto">
        {isWebLanguage ? (
          <iframe
            ref={iframeRef}
            title="Code Preview"
            className="w-full h-full border-none bg-white"
            sandbox="allow-scripts"
          />
        ) : (
          <div className="p-4 font-mono text-sm text-[#d4d4d4] whitespace-pre-wrap selection:bg-[#264f78]">
            {output ? (
              output
            ) : (
              <span className="text-muted-foreground italic">No output yet. Click 'Run Code' to execute...</span>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
