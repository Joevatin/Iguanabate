(function () {
  const reduce = document.documentElement.classList.contains("reduce");
  const splash = document.getElementById("splash");
  const main = document.getElementById("main");
  const template = document.getElementById("ig-template");
  const PHOTOS = [
    { src: "assets/iguanas/1.png", ratio: 371 / 820 },
    { src: "assets/iguanas/2.png", ratio: 395 / 820 },
    { src: "assets/iguanas/3.png", ratio: 345 / 820 },
    { src: "assets/iguanas/4.png", ratio: 302 / 819 },
    { src: "assets/iguanas/5.png", ratio: 286 / 820 },
    { src: "assets/iguanas/6.png", ratio: 316 / 820 }
  ];

  const heroArt = document.querySelector("[data-iguana]");
  if (template && heroArt) {
    heroArt.appendChild(template.content.querySelector("svg").cloneNode(true));
  }

  if (reduce) {
    splash.remove();
  } else {
    main.inert = true;
    initIntro();
  }

  initSite();

  function initIntro() {
    const herd = document.getElementById("herd");
    const enterBtn = document.getElementById("enter");
    const enterCopy = document.querySelector(".enter-copy");
    const reveal = document.getElementById("reveal");
    let started = false;
    const iguanas = buildHerd(herd);
    enterBtn.focus({ preventScroll: true });

    splash.addEventListener("pointerdown", start);
    enterBtn.addEventListener("click", start);

    if (window.matchMedia("(pointer: fine)").matches) {
      let frame = 0;
      let point = null;
      splash.addEventListener("pointermove", onMove);
      function onMove(event) {
        if (started) return;
        point = event;
        if (frame) return;
        frame = requestAnimationFrame(function () {
          frame = 0;
          if (!point || started) return;
          const px = point.clientX / window.innerWidth - 0.5;
          const py = point.clientY / window.innerHeight - 0.5;
          iguanas.forEach(function (el) {
            const depth = Number(el.dataset.depth) || 0.5;
            el.querySelector(".ig-parallax").style.transform =
              "translate(" + (-px * 22 * depth) + "px, " + (-py * 14 * depth) + "px)";
          });
        });
      }
    }

    function start(event) {
      if (started) return;
      started = true;
      if (event) event.preventDefault();
      splash.classList.add("is-fleeing");
      enterCopy.setAttribute("aria-hidden", "true");
      iguanas.forEach(flee);
      window.setTimeout(function () {
        splash.classList.add("is-revealing");
        reveal.removeAttribute("aria-hidden");
      }, 980);
      window.setTimeout(function () {
        splash.classList.add("is-done");
        document.body.classList.remove("intro-lock");
        main.inert = false;
        main.focus({ preventScroll: true });
      }, 2700);
      window.setTimeout(function () {
        if (splash.isConnected) splash.remove();
      }, 3600);
    }
  }

  function buildHerd(herd) {
    if (!herd) return [];
    const small = window.innerWidth < 720;
    const raw = Math.round((window.innerWidth * window.innerHeight) / (small ? 3200 : 4600));
    const count = Math.max(small ? 100 : 180, Math.min(small ? 150 : 260, raw));
    const cols = Math.ceil(Math.sqrt(count * (window.innerWidth / Math.max(window.innerHeight, 1))));
    const rows = Math.ceil(count / cols);
    const nodes = [];
    let n = 0;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (n >= count) break;
        const photo = PHOTOS[(n * 3 + r) % PHOTOS.length];
        const node = document.createElement("div");
        const parallax = document.createElement("div");
        const bob = document.createElement("div");
        const img = document.createElement("img");
        const cell = Math.max(window.innerWidth / cols, window.innerHeight / rows);
        const width = cell * (2.8 + Math.random() * 1.7);
        const height = width * photo.ratio;
        const jx = (Math.random() - 0.5) * 1.15;
        const jy = (Math.random() - 0.5) * 1.15;
        const x = ((c + 0.5 + jx) / cols) * 112 - 6;
        const y = ((r + 0.5 + jy) / rows) * 116 - 8;
        const rest = (Math.random() * 360).toFixed(1);

        node.className = "ig";
        node.setAttribute("aria-hidden", "true");
        parallax.className = "ig-parallax";
        bob.className = "ig-bob";
        img.src = photo.src;
        img.alt = "";
        img.draggable = false;
        bob.appendChild(img);
        parallax.appendChild(bob);
        node.appendChild(parallax);
        node.style.left = "calc(" + x.toFixed(2) + "% - " + (width / 2).toFixed(1) + "px)";
        node.style.top = "calc(" + y.toFixed(2) + "% - " + (height / 2).toFixed(1) + "px)";
        node.style.width = width.toFixed(1) + "px";
        node.style.zIndex = String(1 + Math.floor(Math.random() * 80));
        node.style.transform = "rotate(" + rest + "deg)";
        node.dataset.rest = rest;
        node.dataset.depth = (0.4 + Math.random() * 0.8).toFixed(2);
        herd.appendChild(node);
        nodes.push(node);
        n += 1;
      }
    }
    return nodes;
  }

  function flee(el) {
    const rect = el.getBoundingClientRect();
    const ix = rect.left + rect.width / 2;
    const iy = rect.top + rect.height / 2;
    let dx = ix - window.innerWidth / 2;
    let dy = iy - window.innerHeight / 2;
    if (Math.hypot(dx, dy) < 28) {
      const angle = Math.random() * Math.PI * 2;
      dx = Math.cos(angle);
      dy = Math.sin(angle);
    }
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const rest = Number(el.dataset.rest) || 0;
    const fleeDeg = Math.atan2(dy, dx) * 180 / Math.PI;
    let turn = (fleeDeg - rest) % 360;
    if (turn > 180) turn -= 360;
    if (turn < -180) turn += 360;
    const aim = rest + turn;
    const dist = Math.max(window.innerWidth, window.innerHeight) * 0.9;
    el.classList.add("is-running");
    el.animate(
      [
        { transform: "translate(0px, 0px) rotate(" + rest.toFixed(2) + "deg)" },
        { transform: "translate(0px, 0px) rotate(" + aim.toFixed(2) + "deg)", offset: 0.14 },
        { transform: "translate(" + (dx * dist).toFixed(1) + "px, " + (dy * dist).toFixed(1) + "px) rotate(" + aim.toFixed(2) + "deg)" }
      ],
      {
        duration: 1500 + Math.random() * 500,
        delay: Math.random() * 140,
        easing: "cubic-bezier(.3,.05,.2,1)",
        fill: "forwards"
      }
    );
  }

  function initSite() {
    const head = document.querySelector(".site-head");
    const toggle = document.querySelector(".nav-toggle");
    const nav = document.getElementById("nav");
    const form = document.getElementById("order-form");

    function onScroll() {
      head.classList.toggle("is-stuck", window.scrollY > 6);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    toggle.addEventListener("click", function () {
      const open = nav.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
    });

    nav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        nav.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const note = form.querySelector(".form-note");
      const button = form.querySelector("button[type='submit']");
      if (form.elements.company.value) return;
      const payload = Object.fromEntries(new FormData(form).entries());
      button.disabled = true;
      note.textContent = "Sending your order…";
      try {
        const response = await fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await response.json();
        if (!response.ok) {
          note.textContent = data.error || "The order could not be saved. Check the form and try again.";
          return;
        }
        form.reset();
        note.textContent = "Order " + data.order + " is in. The crew can see it and will follow up with a time.";
      } catch (error) {
        note.textContent = "The order could not be sent. The site server needs to be running.";
      } finally {
        button.disabled = false;
      }
    });
  }
})();
