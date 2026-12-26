/** Annotation types that tell the reporter why a case was not run. */
export const notRun = {
  waived: 'gauntlet:waived',
  notApplicable: 'gauntlet:not-applicable',
  untestable: 'gauntlet:untestable',
} as const;
