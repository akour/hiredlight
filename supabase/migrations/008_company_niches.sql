-- Niches for the public "picks of the day" page: three picks per industry.
-- Companies keep their niche in companies.industry (was 'tech' for all).
update public.companies set industry = 'Mobile games' where name in ('Product Madness', 'Miniclip', 'Playtika', 'Tilting Point', 'Scopely', 'Stillfront', 'Homa Games', 'Dream Games', 'Moon Active', 'Rovio', 'Supercell', 'Kwalee', 'Riot Games', 'FunPlus', 'King', 'Gameloft', 'Voodoo', 'Huuuge Games', 'NetEase Games', 'Socialpoint', 'Wildlife Studios', 'Tactile Games', 'Goodgame Studios', 'Unity', 'Epic Games', 'Niantic', 'Take-Two Interactive', '2K', 'Nexon', 'Kabam', 'Tripledot Studios', 'Zynga');
update public.companies set industry = 'App growth & marketing' where name in ('Superscale', 'AppAgent', 'AppLovin', 'RevenueCat', 'AppsFlyer', 'Adjust', 'Sensor Tower', 'Branch', 'Amplitude', 'Braze', 'OneSignal', 'Airship');
update public.companies set industry = 'AI' where name in ('Anthropic', 'OpenAI', 'Mistral AI', 'Perplexity', 'Cohere', 'ElevenLabs', 'Scale AI', 'Hugging Face', 'Databricks', 'Voxel51', 'Replit');
update public.companies set industry = 'SaaS & tools' where name in ('Figma', 'Canva', 'Notion', 'Linear', 'Webflow', 'Zapier', 'GitLab', 'Shopify', 'Vercel', 'Automattic', 'Doist', 'Buffer', 'SafetyWing', 'Supabase', 'Render', 'Sentry', 'PostHog', 'Studio', 'Step', 'Fivetran');
-- Today's single list of 3 was made before niches; let the engine redo today with 3 per niche.
delete from public.daily where day = '2026-12-08';
