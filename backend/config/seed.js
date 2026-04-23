require('dotenv').config();
const { pool, query } = require('./db');
const logger = require('./logger');

const sampleQuestions = [
  // General Knowledge
  { question_text: 'What is the capital city of India?', option_a: 'Mumbai', option_b: 'New Delhi', option_c: 'Kolkata', option_d: 'Chennai', correct_option: 'B', category: 'geography', difficulty: 'easy' },
  { question_text: 'Which planet is known as the Red Planet?', option_a: 'Venus', option_b: 'Jupiter', option_c: 'Mars', option_d: 'Saturn', correct_option: 'C', category: 'science', difficulty: 'easy' },
  { question_text: 'Who wrote the Indian national anthem "Jana Gana Mana"?', option_a: 'Mahatma Gandhi', option_b: 'Jawaharlal Nehru', option_c: 'Rabindranath Tagore', option_d: 'Bankim Chandra', correct_option: 'C', category: 'history', difficulty: 'easy' },
  { question_text: 'What is the chemical symbol for Gold?', option_a: 'Go', option_b: 'Gd', option_c: 'Au', option_d: 'Ag', correct_option: 'C', category: 'science', difficulty: 'easy' },
  { question_text: 'Which is the largest ocean on Earth?', option_a: 'Atlantic Ocean', option_b: 'Indian Ocean', option_c: 'Arctic Ocean', option_d: 'Pacific Ocean', correct_option: 'D', category: 'geography', difficulty: 'easy' },
  { question_text: 'How many players are there in a cricket team?', option_a: '9', option_b: '10', option_c: '11', option_d: '12', correct_option: 'C', category: 'sports', difficulty: 'easy' },
  { question_text: 'Which city hosted the 2022 FIFA World Cup?', option_a: 'Dubai', option_b: 'Doha (Qatar)', option_c: 'Riyadh', option_d: 'Abu Dhabi', correct_option: 'B', category: 'sports', difficulty: 'easy' },
  { question_text: 'What does CPU stand for?', option_a: 'Central Processing Unit', option_b: 'Computer Personal Unit', option_c: 'Central Program Utility', option_d: 'Core Processing Unit', correct_option: 'A', category: 'tech', difficulty: 'easy' },
  { question_text: 'Who is known as the Father of the Indian Constitution?', option_a: 'Mahatma Gandhi', option_b: 'Jawaharlal Nehru', option_c: 'B.R. Ambedkar', option_d: 'Sardar Patel', correct_option: 'C', category: 'history', difficulty: 'medium' },
  { question_text: 'What is the largest state in India by area?', option_a: 'Maharashtra', option_b: 'Uttar Pradesh', option_c: 'Rajasthan', option_d: 'Madhya Pradesh', correct_option: 'C', category: 'geography', difficulty: 'medium' },
  { question_text: 'Which Indian cricketer has scored the most international centuries?', option_a: 'Rahul Dravid', option_b: 'Sachin Tendulkar', option_c: 'Virat Kohli', option_d: 'Ricky Ponting', correct_option: 'B', category: 'sports', difficulty: 'easy' },
  { question_text: 'What is the speed of light?', option_a: '300,000 km/s', option_b: '150,000 km/s', option_c: '450,000 km/s', option_d: '200,000 km/s', correct_option: 'A', category: 'science', difficulty: 'medium' },
  { question_text: 'Which Bollywood film won the first Academy Award?', option_a: 'Mother India', option_b: 'Lagaan', option_c: 'Salaam Bombay!', option_d: 'Guide', correct_option: 'C', category: 'bollywood', difficulty: 'hard' },
  { question_text: 'What year was the first iPhone released?', option_a: '2005', option_b: '2006', option_c: '2007', option_d: '2008', correct_option: 'C', category: 'tech', difficulty: 'medium' },
  { question_text: 'Which river is known as the "Sorrow of Bihar"?', option_a: 'Ganga', option_b: 'Kosi', option_c: 'Gandak', option_d: 'Son', correct_option: 'B', category: 'geography', difficulty: 'hard' },
  { question_text: 'The Indian Space Research Organisation (ISRO) was founded in which year?', option_a: '1962', option_b: '1969', option_c: '1972', option_d: '1975', correct_option: 'B', category: 'science', difficulty: 'medium' },
  { question_text: 'Who directed the Bollywood film "Dilwale Dulhania Le Jayenge"?', option_a: 'Karan Johar', option_b: 'Sanjay Leela Bhansali', option_c: 'Aditya Chopra', option_d: 'Farhan Akhtar', correct_option: 'C', category: 'bollywood', difficulty: 'medium' },
  { question_text: 'What is the boiling point of water in Celsius?', option_a: '90°C', option_b: '95°C', option_c: '100°C', option_d: '105°C', correct_option: 'C', category: 'science', difficulty: 'easy' },
  { question_text: 'In which year did India gain independence?', option_a: '1945', option_b: '1946', option_c: '1947', option_d: '1948', correct_option: 'C', category: 'history', difficulty: 'easy' },
  { question_text: 'What is the national sport of India?', option_a: 'Cricket', option_b: 'Hockey', option_c: 'Kabaddi', option_d: 'Badminton', correct_option: 'B', category: 'sports', difficulty: 'medium' },
  { question_text: 'Which company created the Android operating system?', option_a: 'Apple', option_b: 'Samsung', option_c: 'Google', option_d: 'Microsoft', correct_option: 'C', category: 'tech', difficulty: 'easy' },
  { question_text: 'Mount Everest is located on the border between which two countries?', option_a: 'India and China', option_b: 'Nepal and China', option_c: 'Nepal and India', option_d: 'Bhutan and China', correct_option: 'B', category: 'geography', difficulty: 'medium' },
  { question_text: 'Who invented the telephone?', option_a: 'Thomas Edison', option_b: 'Nikola Tesla', option_c: 'Alexander Graham Bell', option_d: 'James Watt', correct_option: 'C', category: 'science', difficulty: 'easy' },
  { question_text: 'Which Bollywood actor is known as "Bhaijaan"?', option_a: 'Shah Rukh Khan', option_b: 'Salman Khan', option_c: 'Aamir Khan', option_d: 'Ranbir Kapoor', correct_option: 'B', category: 'bollywood', difficulty: 'easy' },
  { question_text: 'How many states does India have?', option_a: '26', option_b: '27', option_c: '28', option_d: '29', correct_option: 'C', category: 'general', difficulty: 'medium' },
];

const seed = async () => {
  try {
    logger.info('Seeding database...');

    // Create a default admin user
    const adminResult = await query(
      `INSERT INTO users (phone, name, is_admin, wallet_balance) 
       VALUES ('9999999999', 'Admin', TRUE, 1000.00) 
       ON CONFLICT (phone) DO UPDATE SET is_admin = TRUE
       RETURNING id`
    );
    const adminId = adminResult.rows[0].id;
    logger.info(`Admin user created/updated. ID: ${adminId}`);
    logger.info('Admin phone: 9999999999');

    // Insert questions
    let inserted = 0;
    for (const q of sampleQuestions) {
      try {
        await query(
          `INSERT INTO questions (question_text, option_a, option_b, option_c, option_d, correct_option, category, difficulty, created_by) 
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [q.question_text, q.option_a, q.option_b, q.option_c, q.option_d, q.correct_option, q.category, q.difficulty, adminId]
        );
        inserted++;
      } catch (e) {
        // Skip duplicates
      }
    }
    logger.info(`✅ Seeded ${inserted} questions`);

    // Create a sample game
    await query(
      `INSERT INTO games (title, entry_fee, max_players, starts_at, created_by, status)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT DO NOTHING`,
      ['🎮 Welcome Quiz Battle', 50, 100, new Date(Date.now() + 3600000).toISOString(), adminId, 'WAITING']
    );
    logger.info('✅ Sample game created');

    logger.info('');
    logger.info('🚀 SEED COMPLETE!');
    logger.info('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    logger.info('Admin Login: Phone 9999999999');
    logger.info('OTP will appear in server console');
    logger.info('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  } catch (error) {
    logger.error('Seed failed:', error);
    throw error;
  } finally {
    await pool.end();
  }
};

seed().catch(console.error);
