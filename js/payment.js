// The Payment method page. Nothing here takes or stores payment details: it
// only remembers which method the visitor would like once payments exist.
const METHOD_KEY = "dualtrading-payment";
const methods = document.getElementById("methods");
let wanted = "demo";
try { wanted = localStorage.getItem(METHOD_KEY) || "demo"; } catch { /* storage is blocked */ }
const chosen = [...methods.elements.method].find((input) => input.value === wanted);
if (chosen) chosen.checked = true;

function explain() {
  document.getElementById("method-message").textContent = {
    demo: "", card: "Saved as your choice for later. Evaluations still use demo credits.", bank: "Saved as your choice for later. Evaluations still use demo credits.",
  }[methods.elements.method.value];
}
methods.addEventListener("change", () => {
  try { localStorage.setItem(METHOD_KEY, methods.elements.method.value); } catch { /* storage is blocked */ }
  explain();
});
explain();
