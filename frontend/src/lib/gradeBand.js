// The CBC level (EE1 ... BE2, or EE ... BE for Grades 4-6) for a score.
export function getGradeBand(score, grade) {
  if (!grade) return null;
  if (grade >= 4 && grade <= 6) {
    if (score >= 75)
      return {
        grade: "EE",
        label: "Exceeds Expectations",
        color: "#3CCB8B",
        bg: "rgba(60,203,139,0.14)",
      };
    if (score >= 50)
      return {
        grade: "ME",
        label: "Meets Expectations",
        color: "#7FB0EA",
        bg: "rgba(77,141,218,0.14)",
      };
    if (score >= 25)
      return {
        grade: "AE",
        label: "Approaches Expectations",
        color: "#E8B65B",
        bg: "rgba(232,182,91,0.14)",
      };
    return {
      grade: "BE",
      label: "Below Expectations",
      color: "#F07178",
      bg: "rgba(240,113,120,0.14)",
    };
  }
  if (score >= 90)
    return {
      grade: "EE1",
      label: "Exceeds Expectations",
      color: "#3CCB8B",
      bg: "rgba(60,203,139,0.14)",
    };
  if (score >= 75)
    return {
      grade: "EE2",
      label: "Exceeds Expectations",
      color: "#3CCB8B",
      bg: "rgba(60,203,139,0.14)",
    };
  if (score >= 58)
    return {
      grade: "ME1",
      label: "Meets Expectations",
      color: "#7FB0EA",
      bg: "rgba(77,141,218,0.14)",
    };
  if (score >= 41)
    return {
      grade: "ME2",
      label: "Meets Expectations",
      color: "#7FB0EA",
      bg: "rgba(77,141,218,0.14)",
    };
  if (score >= 31)
    return {
      grade: "AE1",
      label: "Approaches Expectations",
      color: "#E8B65B",
      bg: "rgba(232,182,91,0.14)",
    };
  if (score >= 21)
    return {
      grade: "AE2",
      label: "Approaches Expectations",
      color: "#E8B65B",
      bg: "rgba(232,182,91,0.14)",
    };
  if (score >= 11)
    return {
      grade: "BE1",
      label: "Below Expectations",
      color: "#F07178",
      bg: "rgba(240,113,120,0.14)",
    };
  return {
    grade: "BE2",
    label: "Below Expectations",
    color: "#F07178",
    bg: "rgba(240,113,120,0.14)",
  };
}
