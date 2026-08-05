const CONTACT_PLACEHOLDER_PAIRS = [
    ["金澤朋子", "kanatomo"],
    ["宮本佳林", "karin"],
    ["秋山眞緒", "mao"],
    ["段原瑠々", "ruru"],
    ["宮崎由加", "yuka"],
    ["植村あかり", "akari"],
    ["梁川奈々美", "nanami"],
    ["高木紗友希", "sayuki"],
    ["寺田光男", "terada"],
    ["大久保薫", "kaoru"],
    ["児玉雨子", "ameko"],
    ["嗣永桃子", "momochi"],
    ["飯田圭織", "kaori"],
    ["船木結", "musubu"],
    ["江端妃咲", "kisaki"],
    ["有澤一華", "ichika"],
    ["吉澤ひとみ", "yoshizawa"],
    ["藤本美貴", "miki"],
    ["松浦亜弥", "aya"],
    ["鈴木俊介", "shunsuke"],
    ["竹内朱莉", "akari2"],
    ["田村芽実", "meimi"],
    ["西田汐里", "shiori"],
    ["佐藤優樹", "masaki"],
] as const;

export function getContactPlaceholders(): { name: string; email: string } {
    const index = Math.floor(Math.random() * CONTACT_PLACEHOLDER_PAIRS.length);
    const [name, emailLocalPart] = CONTACT_PLACEHOLDER_PAIRS[index];
    return {
        name: `例: ${name}`,
        email: `例: ${emailLocalPart}@example.com`,
    };
}
