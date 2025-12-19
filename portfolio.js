// =========== MENU MOBILE ===========
const menuToggle = document.getElementById("menuToggle");
const mobileMenu = document.getElementById("mobileMenu");

if (menuToggle && mobileMenu) {
  menuToggle.addEventListener("click", () => {
    mobileMenu.style.display =
      mobileMenu.style.display === "flex" ? "none" : "flex";
  });

  mobileMenu.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      mobileMenu.style.display = "none";
    });
  });
}

// =========== ANNÉE DANS LE FOOTER ===========
const yearSpan = document.getElementById("year");
if (yearSpan) {
  yearSpan.textContent = new Date().getFullYear();
}

// =========== FORMULAIRE CONTACT (EmailJS) ===========
const contactForm = document.getElementById("contactForm");
const formStatus = document.getElementById("formStatus");

if (contactForm) {
  contactForm.addEventListener("submit", function (event) {
    event.preventDefault();

    if (formStatus) {
      formStatus.textContent = "Envoi en cours...";
      formStatus.style.color = "#e5e7eb";
    }

    // 🔁 Remplace par tes vrais IDs EmailJS
    const SERVICE_ID = "service_ll7twsp";
    const TEMPLATE_ID = "template_eoub14g";

    emailjs
      .sendForm(SERVICE_ID, TEMPLATE_ID, contactForm)
      .then(() => {
        if (formStatus) {
          formStatus.textContent = "Merci, votre message a été envoyé avec succès !";
          formStatus.style.color = "#22c55e";
        }
        contactForm.reset();
      })
      .catch((error) => {
        console.error("Erreur EmailJS :", error);
        if (formStatus) {
          formStatus.textContent =
            "Une erreur est survenue. Merci de réessayer plus tard ou de me contacter directement par e-mail.";
          formStatus.style.color = "#f97373";
        }
      });
  });
}
