import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import AuthLayout from '../components/auth/AuthLayout.jsx';

export const PORTFOLIO_URL = 'https://twinsdev.ucan-mih.com';

const PAGE_TITLE = "À propos — L'Alliée Virtuelle";
const PAGE_DESCRIPTION =
  "L'Alliée Virtuelle, application web de suivi des tâches et de gestion d'équipe, conçue, designée et développée par TwinsDev.";

const DEVELOPERS = ['RAZAFIMAMONJY Faneva Loic', 'RAZAFIMAMONJY Fahendrena Marco'];

function useDocumentMeta(title, description) {
  useEffect(() => {
    const previousTitle = document.title;
    const meta = document.querySelector('meta[name="description"]');
    const previousDescription = meta?.getAttribute('content');
    document.title = title;
    meta?.setAttribute('content', description);
    return () => {
      document.title = previousTitle;
      if (meta && previousDescription != null) meta.setAttribute('content', previousDescription);
    };
  }, [title, description]);
}

function About() {
  useDocumentMeta(PAGE_TITLE, PAGE_DESCRIPTION);

  return (
    <AuthLayout
      wide
      showAboutLink={false}
      title="À propos"
      subtitle="L'Alliée Virtuelle"
      footer={<Link to="/login">Retour à la connexion</Link>}
    >
      <div className="about-content">
        <section className="about-section">
          <h2>La plateforme</h2>
          <p>
            L'Alliée Virtuelle est une application web de suivi des tâches et de gestion d'équipe. Chaque membre
            organise ses tâches du jour, suit son temps de travail, déclare ses disponibilités et échange avec
            l'équipe. Les administrateurs pilotent l'activité en temps réel : création et validation des tâches,
            planning et présence, statistiques et assistant IA.
          </p>
        </section>

        <section className="about-section">
          <h2>Conception et développement</h2>
          <p>
            La conception, le design et le développement de l'application web L'Alliée Virtuelle ont été réalisés
            par <strong>TwinsDev</strong> :
          </p>
          <ul className="about-devs">
            {DEVELOPERS.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
          <p>
            Portfolio :{' '}
            <a href={PORTFOLIO_URL} target="_blank" rel="noopener">
              twinsdev.ucan-mih.com
            </a>
          </p>
        </section>
      </div>
    </AuthLayout>
  );
}

export default About;
