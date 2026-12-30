import type { UserRole } from "@/types";

export interface TourStep {
  id: string;
  title: string;
  description: string;
  badge?: string;
  selector?: string;
  mobileSelector?: string;
}

export type TourRoleGroup = "player" | "medical" | "scouting" | "physical" | "staff";

export function getTourRoleGroup(role: UserRole | string): TourRoleGroup {
  if (role === "player") return "player";
  if (role === "medical_director" || role === "physio") return "medical";
  if (role === "sporting_director") return "scouting";
  if (role === "physical_coach") return "physical";
  return "staff";
}

export function getTourStepsForRole(role: UserRole | string, clubName = "ClubLab"): TourStep[] {
  const group = getTourRoleGroup(role);

  if (group === "player") {
    return [
      {
        id: "player-welcome",
        badge: "Portal del Jugador",
        title: `Bienvenido a ${clubName}`,
        description:
          "En esta guía rápida te mostramos lo esencial para registrar tu estado diario, consultar tus partidos y gestionar tus citas médicas desde el móvil.",
      },
      {
        id: "player-status",
        badge: "Diario",
        title: "Mi Estado y Check-in",
        description:
          "Completa tu cuestionario wellness antes de entrenar y tu RPE al acabar. El cuerpo técnico ajusta la carga según tus sensaciones reales.",
        selector: '[data-tour="nav-player"]',
        mobileSelector: '[data-tour="player-nav-status"]',
      },
      {
        id: "player-matches",
        badge: "Competición",
        title: "Partidos y Actas",
        description:
          "Revisa convocatorias, minutos disputados y estadísticas oficiales de tu equipo en cada jornada.",
        mobileSelector: '[data-tour="player-nav-matches"]',
      },
      {
        id: "player-recs",
        badge: "Salud y Camilla",
        title: "Avisos y Fisioterapia",
        description:
          "Consulta recomendaciones personalizadas del staff, solicita turno en camilla o reporta una molestia confidencialmente.",
        mobileSelector: '[data-tour="player-nav-recs"]',
      },
      {
        id: "player-profile",
        badge: "Privacidad",
        title: "Tu Perfil y Ajustes",
        description:
          "Actualiza tus datos deportivos, cambia tu contraseña o controla tus consentimientos de privacidad en cualquier momento.",
        selector: '[data-tour="nav-settings"]',
        mobileSelector: '[data-tour="player-nav-profile"]',
      },
    ];
  }

  if (group === "medical") {
    const label = role === "medical_director" ? "Dirección Médica" : "Fisioterapia";
    return [
      {
        id: "medical-welcome",
        badge: label,
        title: `Bienvenido al Área Médica de ${clubName}`,
        description:
          "Centraliza citas de camilla, seguimiento de lesiones en 4 fases (RTP) e informes confidenciales con una interfaz pensada para el día a día.",
      },
      {
        id: "medical-injuries",
        badge: "Agenda",
        title: "Consulta y Citas del Día",
        description:
          "Abre franjas horarias, auto-asigna turnos a la plantilla y registra el estado tras cada tratamiento (apto, adaptado o no apto).",
        selector: '[data-tour="nav-injuries"]',
        mobileSelector: '[data-tour="mobile-nav-injuries"]',
      },
      {
        id: "medical-rtp",
        badge: "Readaptación",
        title: "Pipeline RTP (4 Fases)",
        description:
          "Controla la evolución de cada baja desde la fase aguda hasta el alta competitiva y envía avisos directos al cuerpo técnico.",
        selector: '[data-tour="nav-injuries"]',
        mobileSelector: '[data-tour="mobile-nav-injuries"]',
      },
      {
        id: "medical-context",
        badge: "Calendario",
        title: "Entrenamientos y Partidos",
        description:
          "Consulta sesiones y partidos para coordinar cargas, convocatorias y revisiones previas al encuentro.",
        selector: '[data-tour="nav-training"]',
        mobileSelector: '[data-tour="mobile-nav-training"]',
      },
      {
        id: "medical-settings",
        badge: "Permisos",
        title: "Ajustes y Capacidades Médicas",
        description:
          role === "medical_director"
            ? "Desde Ajustes → Área Médica puedes definir la duración de consulta y qué capacidades tiene asignadas tu rol y el fisioterapeuta."
            : "Desde Ajustes → Fisioterapia puedes configurar tu cuenta y la duración predeterminada de cada franja de consulta.",
        selector: '[data-tour="nav-settings"]',
        mobileSelector: '[data-tour="mobile-nav-more"]',
      },
    ];
  }

  if (group === "scouting") {
    return [
      {
        id: "scout-welcome",
        badge: "Dirección Deportiva",
        title: `Bienvenido a ${clubName}`,
        description:
          "Explora rendimiento real de tu equipo, detecta carencias de plantilla y compara objetivos de mercado entre categorías.",
      },
      {
        id: "scout-context",
        badge: "Contexto",
        title: "Selector de Equipo y Temporada",
        description:
          "Cambia fácilmente entre equipos y temporadas para filtrar todos los paneles e informes automáticamente.",
        selector: '[data-tour="header-context"]',
        mobileSelector: '[data-tour="header-context"]',
      },
      {
        id: "scout-module",
        badge: "Mercado",
        title: "Scouting y Sugerencias",
        description:
          "Usa el explorador universal, el detector de necesidades de plantilla y las comparativas 1 clic contra tus titulares.",
        selector: '[data-tour="nav-scouting"]',
        mobileSelector: '[data-tour="mobile-nav-scouting"]',
      },
      {
        id: "scout-matches",
        badge: "Competición",
        title: "Partidos y Análisis de Rivales",
        description:
          "Accede a actas oficiales, clasificación normalizada, líderes de liga e informes tácticos de cada rival.",
        selector: '[data-tour="nav-matches"]',
        mobileSelector: '[data-tour="mobile-nav-matches"]',
      },
      {
        id: "scout-settings",
        badge: "Configuración",
        title: "Ajustes y Videoanálisis",
        description:
          "Personaliza tus etiquetas y preferencias de corte de vídeo y gestiona tu seguridad personal.",
        selector: '[data-tour="nav-settings"]',
        mobileSelector: '[data-tour="mobile-nav-more"]',
      },
    ];
  }

  if (group === "physical") {
    return [
      {
        id: "phys-welcome",
        badge: "Preparación Física",
        title: `Bienvenido a ${clubName}`,
        description:
          "Monitoriza cargas internas y externas, wellness diario, tests físicos y prevención de lesiones desde un solo lugar.",
      },
      {
        id: "phys-perf",
        badge: "Cargas",
        title: "Rendimiento Físico",
        description:
          "Supervisa alertas de fatiga, ACWR, GPS y evolución en tests de fuerza, velocidad y antropometría.",
        selector: '[data-tour="nav-performance"]',
        mobileSelector: '[data-tour="mobile-nav-performance"]',
      },
      {
        id: "phys-training",
        badge: "Sesiones",
        title: "Entrenamientos y Asistencia",
        description:
          "Planifica tareas, controla la asistencia y revisa rápidamente qué jugadores completaron check-in y RPE.",
        selector: '[data-tour="nav-training"]',
        mobileSelector: '[data-tour="mobile-nav-training"]',
      },
      {
        id: "phys-players",
        badge: "Plantilla",
        title: "Disponibilidad de Plantilla",
        description:
          "Consulta fichas individuales, histórico de tests y avisos procedentes del área médica.",
        selector: '[data-tour="nav-players"]',
        mobileSelector: '[data-tour="mobile-nav-players"]',
      },
      {
        id: "phys-settings",
        badge: "Ajustes",
        title: "Umbrales, Tests y GPS",
        description:
          "Activa o desactiva tests, configura tu proveedor GPS y calibra los umbrales de alerta en Ajustes.",
        selector: '[data-tour="nav-settings"]',
        mobileSelector: '[data-tour="mobile-nav-more"]',
      },
    ];
  }

  return [
    {
      id: "staff-welcome",
      badge: "Guía Inicial",
      title: `Bienvenido a ${clubName}`,
      description:
        "Te damos un recorrido rápido por las áreas clave de tu panel para que empieces a trabajar sin perder tiempo.",
    },
    {
      id: "staff-context",
      badge: "Contexto",
      title: "Equipo y Temporada",
      description:
        "Utiliza la barra superior para cambiar de temporada (y equipo si tienes acceso a varios) en cualquier pantalla.",
      selector: '[data-tour="header-context"]',
      mobileSelector: '[data-tour="header-context"]',
    },
    {
      id: "staff-squad",
      badge: "Día a día",
      title: "Plantilla y Sesiones",
      description:
        "Gestiona convocatorias, pasa lista en el entrenamiento y consulta el estado de disponibilidad de cada jugador.",
      selector: '[data-tour="nav-training"]',
      mobileSelector: '[data-tour="mobile-nav-training"]',
    },
    {
      id: "staff-perf-med",
      badge: "Salud y Carga",
      title: "Rendimiento y Enfermería",
      description:
        "Revisa alertas de fatiga, cargas semanales y el seguimiento de lesiones coordinado con Dirección Médica y Fisioterapia.",
      selector: '[data-tour="nav-performance"]',
      mobileSelector: '[data-tour="mobile-nav-more"]',
    },
    {
      id: "staff-matches",
      badge: "Competición",
      title: "Partidos, Actas y Scouting",
      description:
        "Consulta actas federativas, clasificación, informe del próximo rival y herramientas de mercado.",
      selector: '[data-tour="nav-matches"]',
      mobileSelector: '[data-tour="mobile-nav-matches"]',
    },
    {
      id: "staff-settings",
      badge: "Perfil",
      title: "Ajustes por Rol",
      description:
        "Cada perfil ve únicamente las opciones de configuración que necesita. Puedes repetir esta guía desde el botón de ayuda o en Ajustes.",
      selector: '[data-tour="nav-settings"]',
      mobileSelector: '[data-tour="mobile-nav-more"]',
    },
  ];
}
