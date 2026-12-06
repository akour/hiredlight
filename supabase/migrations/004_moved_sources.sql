-- Career pages that moved to a hiring system (found by the Source probe on 2026-12-07).
update public.companies set source_type = 'ashby', source_url = 'https://jobs.ashbyhq.com/webflow', last_error = null where name = 'Webflow';
update public.companies set source_type = 'smartrecruiters', source_url = 'https://jobs.smartrecruiters.com/Canva', last_error = null where name = 'Canva';
update public.companies set source_type = 'greenhouse', source_url = 'https://job-boards.greenhouse.io/epicgames', last_error = null where name = 'Epic Games';
update public.companies set source_type = 'greenhouse', source_url = 'https://job-boards.greenhouse.io/appsflyer', last_error = null where name = 'AppsFlyer';
update public.companies set source_type = 'greenhouse', source_url = 'https://job-boards.greenhouse.io/tactilegames', last_error = null where name = 'Tactile Games';
update public.companies set source_type = 'greenhouse', source_url = 'https://job-boards.greenhouse.io/2k', last_error = null where name = '2K';
