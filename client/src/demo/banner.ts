// A small note so nobody mistakes the preview for the real thing.
const el = document.createElement("div");
el.className = "demo-banner";
el.innerHTML = "<b>Preview</b> sample data, nothing is saved. Log in as <code>demo</code> / <code>demo1234</code>. Teammates are simulated.";
const closeBtn = document.createElement("button");
closeBtn.textContent = "×";
closeBtn.setAttribute("aria-label", "Hide note");
closeBtn.onclick = () => el.remove();
el.appendChild(closeBtn);
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => document.body.appendChild(el));
else document.body.appendChild(el);

export {};
