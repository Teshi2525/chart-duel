// The page people in a blocked country get, and the developer page in the owners'
// real-money copy. Invited testers can enter their code,
// and the server answers with a cookie that lets them in (see server/access.js).
document.getElementById("tester").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target, go = form.querySelector("button"), news = form.querySelector(".error");
  go.disabled = true;
  news.textContent = "";
  try {
    const { token, account } = await Online.ask("access", { code: new FormData(form).get("code") });
    if (token) Online.enter({ token, account }); // the developer page
    location.replace(token ? "wallet.html" : "index.html");
  } catch (error) { news.textContent = error.message; go.disabled = false; }
});
