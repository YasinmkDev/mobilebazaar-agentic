"use client";
// Assistant mount section for the home page.
// Loads public/site.js (which boots the agent runtime) only after React
// has mounted, so the storefront renders first and stays usable even if
// the assistant fails to load. Mounted on the home page only; other pages
// link to /#assistant.
import { useEffect } from "react";

let bootStarted = false;

export default function AssistantSection() {
  useEffect(() => {
    if (bootStarted) return;
    bootStarted = true;
    // Dynamic import of a public/ module: the runtime, manifest and
    // actions all resolve relative to /site.js.
    import(/* webpackIgnore: true */ "/site.js" as string).catch((error) => {
      const status = document.querySelector("#assistant-status");
      if (status)
        status.textContent =
          "The assistant could not load. You can still use the page directly.";
      console.error("Assistant startup failed", error);
    });
  }, []);

  return (
    <section id="assistant" className="assistant section wrap" aria-labelledby="assistant-heading">
      <h2 id="assistant-heading">Ask MobileBazaar</h2>
      <p>
        Tell the assistant your budget and what matters — camera, gaming,
        battery — and it will search the real catalogue, compare phones,
        fill your cart and place a Cash on Delivery order.
      </p>
      <p className="assistant-note">
        Your messages and this page&apos;s data go to the LLM provider you
        choose in the settings below. You confirm anything that cannot be
        undone before it happens.
      </p>
      <p id="assistant-status" role="status">
        Connecting the assistant… If this message stays, the assistant could
        not load. You can still use the page directly.
      </p>
      <div id="agent-app">
        <div data-ns-slot="header"></div>
        <div className="assistant-panels">
          <div data-ns-slot="chat"></div>
          <div data-ns-slot="agents"></div>
        </div>
        <div data-ns-slot="settings"></div>
      </div>
    </section>
  );
}
