// Example packs: synthetic requests from a fictional company, "Maple & Co.", one pack per team.
// They show what "say it once, closed only when you confirm" looks like across a whole company.
export const SAMPLE_PACKS = {
  it: {
    label: 'IT',
    requests: [
      { summary: "VPN won't connect and I have a client call at 9 tomorrow", description: 'Working from home today. Error says authentication failed.' },
      { summary: 'Locked out of my account after the password reset', description: 'Sales team, level 2.' },
      { summary: 'Need Figma installed on my new laptop', description: 'Design team, starting a project on Thursday.' },
    ],
  },
  hr: {
    label: 'People / HR',
    requests: [
      { summary: 'New starter joins on Monday and has no laptop or badge yet', description: 'Priya, product designer, level 3. Manager: Tom.' },
      { summary: 'My payslip is missing last month\'s overtime', description: 'Worked 6 extra hours on the stock take weekend.' },
      { summary: '我想查一下今年还剩几天年假', description: '市场部' },
      { summary: "Jordan's last day is Friday", description: 'Account manager, leaving the company. Laptop and badge need to come back.' },
    ],
  },
  finance: {
    label: 'Finance',
    requests: [
      { summary: 'Please reimburse my taxi receipts from the Melbourne trip', description: 'Three receipts attached in the email, total 86 AUD.' },
      { summary: 'Supplier says invoice INV-2207 is 30 days overdue', description: 'Cleaning contractor, they are threatening to pause service.' },
      { summary: 'Need a purchase order for 20 office chairs', description: 'Quote from the furniture supplier is ready.' },
    ],
  },
  legal: {
    label: 'Legal',
    requests: [
      { summary: 'Can legal review this customer contract before Friday?', description: 'Renewal for a retail customer, they changed the liability clause.' },
      { summary: 'NDA needed for a vendor meeting next week', description: 'Mutual NDA, standard terms.' },
      { summary: 'A customer asked us to delete their data under GDPR', description: 'Request came in through support.' },
    ],
  },
  facilities: {
    label: 'Facilities',
    requests: [
      { summary: "The screen in meeting room 3 won't turn on", description: 'Level 3. We have a board meeting there at 2pm.' },
      { summary: 'Kitchen tap on level 2 is leaking', description: 'Water pooling under the sink.' },
      { summary: 'Burning smell from a power socket near desk 14', description: 'Level 4, next to the windows.' },
      { summary: '3楼靠窗那边空调太热了', description: '下午特别明显' },
      { summary: 'Design team is moving desks to level 4 next week', description: '8 people, need screens and badge access on the new floor.' },
    ],
  },
};

export const ALL_SAMPLES = Object.values(SAMPLE_PACKS).flatMap((p) => p.requests);
