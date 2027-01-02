// The page people in a blocked country get. Invited testers can enter their code,
// and the server answers with a cookie that lets them in (see server/access.js).
document.getElementById("tester").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target, go = form.querySelector("button"), news = form.querySelector(".error");
  go.disabled = true;
  news.textContent = "";
  try {
    await Online.ask("access", { code: new FormData(form).get("code") });
    location.replace("index.html");
  } catch (error) { news.textContent = error.message; go.disabled = false; }
});
