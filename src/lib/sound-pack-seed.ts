import { DEFAULT_SOUND_BINDINGS, defaultSoundFileUrl } from '@shared/default-sound-pack';

type SoundDefClient = {
  soundDefinition: {
    findMany: (args: { select: { eventKey: true } }) => Promise<{ eventKey: string }[]>;
    create: (args: {
      data: { eventKey: string; fileUrl: string; fileName: string; volume: number };
    }) => Promise<unknown>;
  };
};

/** Create SoundDefinition rows for pack defaults that are not in the DB yet. Never overwrites. */
export async function seedMissingSoundDefinitions(db: SoundDefClient): Promise<number> {
  let created = 0;
  const have = new Set((await db.soundDefinition.findMany({ select: { eventKey: true } })).map((r) => r.eventKey));
  for (const row of DEFAULT_SOUND_BINDINGS) {
    if (have.has(row.eventKey)) continue;
    await db.soundDefinition.create({
      data: {
        eventKey: row.eventKey,
        fileUrl: defaultSoundFileUrl(row.file),
        fileName: row.fileName,
        volume: 1,
      },
    });
    created += 1;
  }
  return created;
}
