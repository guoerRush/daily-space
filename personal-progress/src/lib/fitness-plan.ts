type TrainingDay = { title: string; groups: [string, string[]][] };

const abs = ["腹部", ["坐姿卷腹", "悬垂举腿"]] satisfies TrainingDay["groups"][number];

export const trainingDays: TrainingDay[] = [
  {
    title: "胸 · 腹部",
    groups: [
      ["胸部", ["杠铃卧推 4×12", "哑铃上斜卧推 4×12", "蝴蝶机夹胸 4×12", "绳索夹下胸 4×12"]],
      abs,
    ],
  },
  {
    title: "背 · 腹部",
    groups: [
      ["背部", [
        "辅助引体 3×12",
        "龙门架直臂下压 4×12",
        "龙门架中距对握下拉 · 14 / 14 / 16 / 14 次",
        "龙门架窄距对握绳索划船 · 14 / 14 / 16 / 14 次",
        "龙门架单边高位下拉 / 固定器械单边高位下拉 · 14 / 14 / 16 / 14 次",
      ]],
      abs,
    ],
  },
  {
    title: "肩 · 腹部",
    groups: [
      ["肩部", ["固定器械坐姿推肩 5×14", "龙门架绳索反向飞鸟 5×14", "哑铃飞鸟 5×14", "杠铃提拉 5×12"]],
      abs,
    ],
  },
  {
    title: "腿",
    groups: [
      ["腿部", ["倒蹬 4×12", "杠铃深蹲 4×12", "保加利亚深蹲 4×12", "大腿后侧训练 4×12"]],
    ],
  },
];

const cycleLength = trainingDays.length + 1;
export const confirmedShoulderDate = "2026-12-23";
const cycleReference = Date.parse(`${confirmedShoulderDate}T00:00:00Z`);

export function trainingCycleIndex(date: string) {
  const days = Math.floor((Date.parse(`${date}T00:00:00Z`) - cycleReference) / 86_400_000);
  const position = days + 2; // The confirmed date is day three.
  return ((position % cycleLength) + cycleLength) % cycleLength;
}

export function trainingWeightKey(day: number, group: string, exercise: string) {
  // The same squat moved to day four. Keep using its existing weight record.
  if (day === 4 && group === "腿部" && exercise === "杠铃深蹲 4×12") {
    return "第 3 天-腿部-杠铃深蹲";
  }
  return `第 ${day} 天-${group}-${exercise}`;
}

export const fitnessGallery = [["/fitness-chest.jpg", "胸 · 腹部"], ["/fitness-back.jpg", "背 · 后肩"], ["/fitness-upper-body.jpg", "上肢肌群"], ["/fitness-legs.jpg", "腿部动作参考"]] as const;
