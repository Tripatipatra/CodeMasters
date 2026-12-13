function toggleForm() {
    let title = document.getElementById("title");
    let name = document.getElementById("name");
    let btn = document.querySelector("button");

    if (title.innerText === "Login") {
        title.innerText = "Signup";
        name.style.display = "block";
        btn.innerText = "Signup";
    } else {
        title.innerText = "Login";
        name.style.display = "none";
        btn.innerText = "Login";
    }
}

async function submitForm() {
    let title = document.getElementById("title").innerText;
    let name = document.getElementById("name").value;
    let email = document.getElementById("email").value;
    let password = document.getElementById("password").value;
    let msg = document.getElementById("msg");

    if (!email || !password) {
        msg.innerText = "Please fill Email and Password";
        return;
    }

    let url = title === "Login" ? "/api/auth/login" : "/api/auth/signup";

    try {
        let res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name, email, password })
        });

        // If server route doesn't exist, show real error
        if (!res.ok) {
            msg.style.color = "red";
            msg.innerText = "Server Error: " + res.status + " - Route " + url + " not found in server.js";
            return;
        }

        let data = await res.json();

        if (data.success) {
            msg.style.color = "green";
            msg.innerText = "Success! Going to home page...";
            setTimeout(() => { window.location.href = "/index.html"; }, 1000);
        } else {
            msg.style.color = "red";
            msg.innerText = data.message || "Login failed, try again";
        }
    } catch (err) {
        msg.style.color = "red";
        msg.innerText = "Cannot connect to server: " + err.message;
    }
}