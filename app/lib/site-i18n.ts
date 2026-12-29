"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

export type SiteLocale = "en" | "fr";

const french: Record<string, string> = {
  "Primary School(National Curriculum)": "École primaire (programme national)",
  "Secondary School(National Curriculum)": "École secondaire (programme national)",
  "Musical Instruments": "Instruments de musique",
  "Cambridge Early Years": "Petite enfance Cambridge",
  "Cambridge Primary": "Primaire Cambridge",
  "Cambridge Lower Secondary": "Premier cycle secondaire Cambridge",
  "Cambridge Upper Secondary": "Second cycle secondaire Cambridge",
  "Language Coaching & Exam Preparation": "Cours de langues et préparation aux examens",
  "Video Production & Filmmaking": "Production vidéo et réalisation de films",
  "Professional Photography": "Photographie professionnelle",
  "Graphic Design": "Graphisme",
  "Deejaying (DJing)": "Mixage DJ",
  "Professional Web Design & Development": "Conception et développement web professionnels",
  "Software Development": "Développement logiciel",
  "Artificial Intelligence & Generative AI": "Intelligence artificielle et IA générative",
  "Digital Marketing": "Marketing numérique",
  "Ages 5 to 11": "De 5 à 11 ans", "Ages 11 to 14": "De 11 à 14 ans", "Ages 14 to 16": "De 14 à 16 ans", "Age 3+": "Dès 3 ans", "All Ages": "Tous âges", "Short Course": "Formation courte",
  "Forum for certified professional teachers": "La plateforme des enseignants professionnels certifiés",
  "Trusted educators providing personalized home and online coaching": "Des enseignants de confiance pour un accompagnement personnalisé à domicile et en ligne",
  "Previous program": "Programme précédent", "Next program": "Programme suivant",
  "Show ": "Afficher ", "No Programs Available": "Aucun programme disponible",
  "We're currently updating our curriculum. Please check back soon for our new learning paths.": "Nous mettons actuellement notre programme à jour. Revenez bientôt découvrir nos nouveaux parcours d’apprentissage.",
  "Our Categories": "Nos programmes", "Learning paths for every goal": "Des parcours d’apprentissage pour chaque objectif",
  "every goal": "chaque objectif",
  "How It ": "Comment ça ", "Works": "marche", "Three simple steps to find the perfect tutor and start growing.": "Trois étapes simples pour trouver l’enseignant idéal et progresser.",
  "Why Choose ": "Pourquoi choisir ", "Premium features built around safety, comfort, and better learning outcomes for you.": "Des services de qualité conçus pour votre sécurité, votre confort et votre réussite.",
  "Privacy ": "Confidentialité", "Policy": "et données personnelles", "Terms of ": "Conditions d’", "Service": "utilisation",
  "Explore our learning categories and find the perfect fit for you.": "Explorez nos programmes et trouvez celui qui vous convient.",
  "We're currently expanding our offerings. Please check back later or contact us for custom tutoring needs.": "Nous élargissons actuellement notre offre. Revenez plus tard ou contactez-nous pour un accompagnement personnalisé.",
  "Request a Custom Category": "Demander un programme personnalisé", "Show more": "Voir plus", "Read more": "En savoir plus",
  "Show Details": "Voir les détails", "Request a Teacher": "Demander un enseignant", "Back to Programs": "Retour aux programmes",
  "Available programs": "Programmes disponibles", "Available ": "Programmes ", "Programs": "Programmes",
  "Available Programs": "Programmes disponibles", "Core curriculum covered": "Programme de base couvert", "Request Teacher": "Demander un enseignant", "No programs added yet.": "Aucun programme n’a encore été ajouté.",
  "Choose a specialized path within ": "Choisissez un parcours spécialisé en ", " to find the perfect tutor.": " pour trouver l’enseignant idéal.",
  "Included Subjects:": "Matières incluses :", "General study topics": "Matières générales", "No courses have been added yet.": "Aucun cours n’a encore été ajouté.",
  "Ready to Find the Right Teacher for You?": "Prêt à trouver l’enseignant qui vous convient ?",
  "Connect with qualified and trusted teachers who match your learning needs, goals, location, and preferred learning style. Whether you’re learning a new subject, developing a skill, preparing for an exam, or pursuing professional growth, CoachPlus Academy helps you find the right teacher for your journey.": "Trouvez des enseignants qualifiés et de confiance, adaptés à vos besoins, vos objectifs, votre lieu et votre style d’apprentissage. Que vous découvriez une matière, développiez une compétence, prépariez un examen ou progressiez professionnellement, CoachPlus Academy vous accompagne.",
  "Get Started Now": "Commencer", "Join as a Teacher": "Rejoindre comme enseignant",
  "Tell us what you need": "Dites-nous ce dont vous avez besoin", "Choose the learning category, course of interest, schedule, goals, and whether lessons should happen online or at home.": "Choisissez le programme, le cours, l’horaire et vos objectifs, puis indiquez si vous préférez des cours en ligne ou à domicile.",
  "Meet matched teachers": "Rencontrez des enseignants adaptés", "We find the great educators by specialty, availability, reviews, and the teaching style that fits you.": "Nous sélectionnons des enseignants selon leur spécialité, leurs disponibilités, leurs avis et leur méthode pédagogique.",
  "Start learning with confidence": "Apprenez en toute confiance", "Book recurring sessions and keep every lesson centered around measurable growth.": "Planifiez vos séances et faites de chaque cours une étape concrète de votre progression.",
  "Verified Teachers": "Enseignants vérifiés", "Every teacher profile is thoroughly vetted for qualifications, experience, and trust.": "Chaque profil est vérifié afin de confirmer les qualifications, l’expérience et la fiabilité de l’enseignant.",
  "Flexible Scheduling": "Horaires flexibles", "Choose online or home coaching on weekdays or weekends that fit your daily schedule.": "Choisissez des cours en ligne ou à domicile, en semaine ou le week-end, selon votre emploi du temps.",
  "Personalized Plans": "Parcours personnalisés", "Lessons are tailored specifically to your learning goals, current pace, and target confidence.": "Les cours sont adaptés à vos objectifs, à votre rythme et à la confiance que vous souhaitez acquérir.",
  "Safe & Trusted Learning": "Un apprentissage sûr et fiable", "A transparent, fully managed experience delivering top-quality coaching without stress or guesswork.": "Un accompagnement transparent et encadré, pour des cours de qualité en toute sérénité.",
  "Platform": "Plateforme", "Legal": "Informations légales", "Application Status": "Suivi de candidature", "Privacy Policy": "Politique de confidentialité", "Terms of Service": "Conditions d’utilisation", "Cookie Policy": "Politique relative aux cookies",
  "Student": "Élève", "Teacher": "Enseignant", "Back Home": "Retour à l’accueil", "Welcome back": "Ravi de vous revoir", "Sign in to continue your learning journey": "Connectez-vous pour poursuivre votre parcours d’apprentissage", "Email Address": "Adresse e-mail", "Password": "Mot de passe", "Toggle password visibility": "Afficher ou masquer le mot de passe", "Sign In": "Se connecter", "Restricted access area. Unauthorized access is prohibited.": "Zone d’accès réservé. Tout accès non autorisé est interdit.", "New to CoachPlus Academy?": "Nouveau sur CoachPlus Academy ?", "Create an account": "Créer un compte", "Forgot your password?": "Mot de passe oublié ?",
  "Application received": "Candidature reçue", "Thanks ": "Merci ", "there": "à vous", " — our team will review your teaching application and email you once a decision is made. There is no account to sign into yet.": " — notre équipe examinera votre candidature et vous informera de sa décision par e-mail. Vous ne pouvez pas encore vous connecter.", "Create your account": "Créer votre compte", "Join CoachPlus Academy in a couple of minutes": "Rejoignez CoachPlus Academy en quelques minutes", "Teaching applications are reviewed by our team before an account is created, so you will receive an email once you are approved.": "Notre équipe examine les candidatures des enseignants avant de créer un compte. Vous recevrez un e-mail si votre candidature est acceptée.", "Full name": "Nom complet", "Email": "E-mail", "Confirm password": "Confirmer le mot de passe", "Hide password": "Masquer le mot de passe", "Show password": "Afficher le mot de passe", "I agree to the ": "J’accepte les ", " and ": " et la ", "Create account": "Créer un compte", "Already have an account?": "Vous avez déjà un compte ?", "Sign in": "Se connecter", "Passwords do not match.": "Les mots de passe ne correspondent pas.", "Password must be at least 8 characters.": "Le mot de passe doit comporter au moins 8 caractères.", "Please accept the terms to continue.": "Veuillez accepter les conditions pour continuer.", "Couldn't create your account. Please try again.": "Impossible de créer votre compte. Veuillez réessayer.", "Couldn't reach the server. Check your connection and try again.": "Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.",
  "Enter your code": "Saisissez votre code", "We sent a 6-digit code to": "Nous avons envoyé un code à 6 chiffres à", "Verification Code": "Code de vérification", "Enter the full 6-digit code.": "Saisissez le code complet à 6 chiffres.", "That code didn't work. Please try again.": "Ce code n’a pas fonctionné. Veuillez réessayer.", "Something went wrong. Please try again.": "Une erreur s’est produite. Veuillez réessayer.", "We couldn't resend the code. Please try again in a moment.": "Impossible de renvoyer le code. Veuillez réessayer dans un instant.", "A new code is on its way.": "Un nouveau code est en cours d’envoi.", "Verify code": "Vérifier le code", "Verify & Sign In": "Vérifier et se connecter", "Change email": "Modifier l’adresse e-mail", "Sending…": "Envoi…", "Resend code": "Renvoyer le code", "Resend code in ": "Renvoyer le code dans ", "s": "s",
  "Your Success Starts with the Right Coach.": "Votre réussite commence avec le bon enseignant.", "Learn on the go — get the CoachPlus app.": "Apprenez partout avec l’application CoachPlus.",
  "Ready to start ": "Prêt à commencer à ", "learning?": "apprendre ?", "Get matched today with a certified teacher tailored precisely to your learning goals.": "Trouvez dès aujourd’hui un enseignant certifié adapté à vos objectifs d’apprentissage.",
  "Not sure where to start?": "Vous ne savez pas par où commencer ?", "Need help choosing?": "Besoin d’aide pour choisir ?", "Tell CoachPlus Academy your goals and we'll recommend the best category and tutor match.": "Parlez-nous de vos objectifs et CoachPlus Academy vous recommandera le programme et l’enseignant adaptés.",
  "Logout": "Déconnexion", "Home": "Accueil", "Categories": "Programmes", "How It Works": "Comment ça marche", "Why Choose Us": "Pourquoi nous choisir", "Become a Teacher": "Devenir enseignant",
  "Language / Langue": "Langue / Language",
  "Loading...": "Chargement…", "Request a": "Demander un", "Request Sent Successfully!": "Demande envoyée avec succès !", "Request not sent": "Demande non envoyée", "Choose a Category": "Choisir un programme", "Please select at least one course": "Veuillez choisir au moins un cours", "Please choose a learning mode": "Veuillez choisir un mode d’apprentissage", "Select days and set times": "Choisissez les jours et les horaires", "Set a from and to time for ": "Indiquez une heure de début et de fin pour ", "Request Sent!": "Demande envoyée !", "Student or Guardian Name": "Nom de l’élève ou du responsable", "Primary Phone Number": "Numéro de téléphone principal", "Secondary Phone Number (Optional)": "Deuxième numéro de téléphone (facultatif)", "Country": "Pays", "City": "Ville", "Preferred Start Date": "Date de début souhaitée", "From": "De", "To": "À", "e.g. Rwanda": "Ex. : Rwanda", "e.g. Kigali": "Ex. : Kigali", "Home Coaching": "Cours à domicile", "Online Coaching": "Cours en ligne", "Coaching Center": "Centre de formation",
  "Applications are Closed": "Les candidatures sont fermées", "We are currently not accepting new teacher applications. Please check back later or follow us for updates on future recruitment cycles.": "Nous n’acceptons pas de nouvelles candidatures pour le moment. Revenez plus tard ou suivez-nous pour connaître les prochaines campagnes de recrutement.", "Return Home": "Retour à l’accueil", "Application Form": "Formulaire de candidature", "Tell us about your expertise and teaching journey": "Parlez-nous de votre expertise et de votre expérience dans l’enseignement", "Personal Information": "Informations personnelles", "Basic details to identify you": "Vos coordonnées principales", "Full Name *": "Nom complet *", "Email Address *": "Adresse e-mail *", "Phone Number *": "Numéro de téléphone *", "Country *": "Pays *", "Province *": "Province *", "District *": "District *", "Sector *": "Secteur *", "Cell *": "Cellule *", "Village *": "Village *", "LinkedIn Profile (Optional)": "Profil LinkedIn (facultatif)", "Instagram Profile (Optional)": "Profil Instagram (facultatif)", "YouTube Channel (Optional)": "Chaîne YouTube (facultatif)", "Other Social Media / Website (Optional)": "Autre réseau social ou site web (facultatif)", "Education": "Formation", "Your academic background": "Votre parcours scolaire et universitaire", "Highest Level of Education / Degree Qualification *": "Niveau d’études ou diplôme le plus élevé *", "Select Level / Degree": "Choisir un niveau ou un diplôme", "1. Bachelor of Education (B.Ed.) — e.g. B.Ed. in Mathematics": "1. Licence en sciences de l’éducation (B.Ed.), par ex. en mathématiques", "2. Bachelor of Science (BSc) — e.g. BSc in Physics": "2. Licence en sciences (BSc), par ex. en physique", "3. Bachelor of Arts (BA) — e.g. BA in English Literature": "3. Licence ès lettres (BA), par ex. en littérature anglaise", "4. Bachelor’s Degree in Educational Psychology, Psychopedagogy, or Psychology": "4. Licence en psychologie de l’éducation, psychopédagogie ou psychologie", "Master's Degree": "Master", "PhD / Doctorate": "Doctorat", "Diploma / Certificate": "Diplôme / certificat", "Other": "Autre", "Field of Study *": "Domaine d’études *", "University/Institution *": "Université ou établissement *", "Graduation Year *": "Année d’obtention du diplôme *", "Teaching Experience": "Expérience dans l’enseignement", "Where and what you&apos;ve taught": "Où et quelles matières vous avez enseignées", "Years of Teaching Experience *": "Années d’expérience dans l’enseignement *", "Select Years": "Choisir le nombre d’années", "Less than 1 year": "Moins d’un an", "1-3 Years": "1 à 3 ans", "4-7 Years": "4 à 7 ans", "8+ Years": "8 ans ou plus", "Select at least one": "Choisissez au moins une matière", "Previous School/Organization": "Établissement ou organisation précédent(e)", "Previous Teaching Position": "Poste d’enseignement précédent", "Briefly describe your teaching experience *": "Décrivez brièvement votre expérience d’enseignement *", "Teaching Skills": "Compétences pédagogiques", "Your pedagogical approach": "Votre approche pédagogique", "What teaching methods do you use? *": "Quelles méthodes pédagogiques utilisez-vous ? *", "How do you handle difficult or struggling students? *": "Comment accompagnez-vous les élèves en difficulté ? *", "How do you keep students engaged? *": "Comment maintenez-vous l’engagement des élèves ? *", "Are you able to teach online? *": "Pouvez-vous enseigner en ligne ? *", "Which online platforms do you use? *": "Quelles plateformes en ligne utilisez-vous ? *", "Availability": "Disponibilités", "When can you start teaching?": "Quand pouvez-vous commencer à enseigner ?", "Employment Type *": "Type d’emploi *", "Select Type": "Choisir un type", "Full-time": "Temps plein", "Part-time": "Temps partiel", "Contract": "Contrat", "Earliest Start Date *": "Date de début la plus proche *", "Final Questions": "Dernières questions", "Tell us a bit more about your motivation": "Parlez-nous de vos motivations", "Why do you want to teach at our institution? *": "Pourquoi souhaitez-vous enseigner dans notre établissement ? *", "Why should we select you? *": "Pourquoi devrions-nous vous choisir ? *", "What can you contribute to our students? *": "Que pouvez-vous apporter à nos élèves ? *", "Application Documents": "Documents de candidature", "Supporting files for your application": "Pièces justificatives de votre candidature", "Upload Your Profile Photo *": "Téléverser votre photo de profil *", "Upload Passport / National ID *": "Téléverser votre passeport ou pièce d’identité *", "Upload CV/Resume *": "Téléverser votre CV *", "Upload Application/Cover Letter *": "Téléverser votre lettre de motivation *", "Diploma Upload *": "Téléverser vos diplômes *", "Criminal Record Certificate *": "Certificat de casier judiciaire *", "Other Certificates (Optional)": "Autres certificats (facultatif)", "Portfolio / Sample Work (Optional)": "Portfolio ou exemples de travaux (facultatif)", "Read about the Terms and Agreement carefully": "Lisez attentivement les conditions et l’accord", "Please review our partnership policies": "Veuillez consulter nos règles de partenariat", "Application Sent!": "Candidature envoyée !", "Document": "Document", "Open in Big Screen": "Ouvrir en plein écran", "Click to open big screen": "Cliquer pour ouvrir en plein écran", "Uploaded Image": "Image téléversée", "Full Screen Preview": "Aperçu plein écran",
  "Hiring Now": "Recrutement en cours", "Inspire the ": "Inspirez la ", "Next Generation": "prochaine génération", "Join CoachPlus Academy&apos;s elite educator network. We connect exceptional teachers with students who are passionate about learning.": "Rejoignez le réseau d’enseignants d’excellence de CoachPlus Academy. Nous mettons en relation des enseignants remarquables et des élèves passionnés par l’apprentissage.", "Programs & Subjects You Can Teach *": "Programmes et matières que vous pouvez enseigner *", "Choose a program, then pick up to ": "Choisissez un programme, puis sélectionnez jusqu’à ", " subjects within it. Select a subject to reveal its available topics.": " matières dans ce programme. Sélectionnez une matière pour afficher les sujets proposés.", "Subjects (max ": "Matières (maximum ", "Topics (max ": "Sujets (maximum ", " topics)": " sujets)", "Pick the days you are available, then choose your working hours (from - to) for each selected day.": "Sélectionnez vos jours de disponibilité, puis indiquez vos heures de travail pour chaque jour.", "Please accept the terms and conditions to continue.": "Veuillez accepter les conditions pour continuer.", "Submitting Application...": "Envoi de la candidature…", "Preparing your application...": "Préparation de votre candidature…", "Submitting application...": "Envoi de la candidature…", "Something went wrong while submitting your application. Please check your connection and try again.": "Une erreur s’est produite lors de l’envoi de votre candidature. Vérifiez votre connexion et réessayez.", "We couldn't submit your application. Please check your connection and try again.": "Impossible d’envoyer votre candidature. Vérifiez votre connexion et réessayez.", "Please accept the terms and conditions to enable submission.": "Veuillez accepter les conditions pour pouvoir envoyer votre candidature.", "Submit Application": "Envoyer la candidature", "Thank you for applying to join CoachPlus Academy. Our academic team will review your profile and get back to you within 3-5 business days.": "Merci d’avoir candidaté auprès de CoachPlus Academy. Notre équipe pédagogique étudiera votre profil et vous répondra sous 3 à 5 jours ouvrables.", "Your application was received, but we could not send the confirmation email. Our team has your application and will follow up with you.": "Votre candidature a bien été reçue, mais nous n’avons pas pu envoyer l’e-mail de confirmation. Notre équipe vous recontactera.", "Track your application status": "Suivre l’état de votre candidature", "Click the box to open and read the terms. You can only tick it after reading the full agreement.": "Cliquez sur la case pour ouvrir et lire les conditions. Vous ne pourrez cocher la case qu’après avoir lu l’accord complet.", "and privacy policy.": "et la politique de confidentialité.", "We couldn't reach the server. Check your internet connection and try again.": "Impossible de joindre le serveur. Vérifiez votre connexion Internet et réessayez.",
  "Thank you for applying to join CoachPlus Academy. Our academic team will review your profile and get back to you within 1-2 weeks.": "Merci d’avoir candidaté auprès de CoachPlus Academy. Notre équipe pédagogique étudiera votre profil et vous répondra sous 1 à 2 semaines.",
};

Object.assign(french, {
  "Find a tutor": "Trouver un tuteur",
  "Browse programs": "Voir les programmes",
  "Create your account": "Créez votre compte",
  "Already have an account?": "Vous avez déjà un compte ?",
  "Log in": "Connexion",
  "Continue with Facebook": "Continuer avec Facebook",
  "Sign up as a student": "S'inscrire comme élève",
  "Sign up as a tutor": "S'inscrire comme tuteur",
  "Your email": "Votre e-mail",
  "Your password": "Votre mot de passe",
  "Find tutors": "Trouver un tuteur",
  "Become a tutor": "Devenir tuteur",
});

const programTerms: Record<string, string> = {
  "Primary": "Primaire", "Primary School": "École primaire", "Secondary": "Secondaire", "Secondary School": "École secondaire", "All Levels": "Tous les niveaux", "Beginner": "Débutant", "Intermediate": "Intermédiaire", "Advanced": "Avancé",
  "Mathematics": "Mathématiques", "Math": "Mathématiques", "English": "Anglais", "French": "Français", "Kinyarwanda": "Kinyarwanda", "Science": "Sciences", "Physics": "Physique", "Chemistry": "Chimie", "Biology": "Biologie", "History": "Histoire", "Geography": "Géographie", "Computer Science": "Informatique", "Languages": "Langues", "Business": "Commerce",
};

export function useSiteLocale(): SiteLocale {
  const [locale, setLocale] = useState<SiteLocale>("en");
  const pathname = usePathname();
  useEffect(() => {
    const readLocale = () => {
      const pathLocale = window.location.pathname.match(/^\/(en|fr)(?:\/|$)/)?.[1];
      const cookieLocale = document.cookie.split("; ").find((item) => item.startsWith("site-locale="))?.split("=")[1];
      setLocale(pathLocale === "fr" || cookieLocale === "fr" ? "fr" : "en");
    };
    readLocale();
    window.addEventListener("site-locale-change", readLocale);
    return () => window.removeEventListener("site-locale-change", readLocale);
  }, [pathname]);
  return locale;
}

export function t(locale: SiteLocale, value: string): string {
  if (locale !== "fr") return value;
  if (french[value]) return french[value];
  let translated = value;
  for (const [english, frenchTerm] of Object.entries(programTerms).sort(([a], [b]) => b.length - a.length)) {
    const escapedTerm = english.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    translated = translated.replace(new RegExp(`\\b${escapedTerm}\\b`, "g"), frenchTerm);
  }
  return translated;
}

export function localizedContent(locale: SiteLocale, english: string, french?: string | null): string {
  return locale === "fr" ? (french?.trim() || t(locale, english)) : english;
}

export function localizedDatabaseText(locale: SiteLocale, english: string, french?: string | null): string {
  return locale === "fr" ? (french?.trim() || english) : english;
}
