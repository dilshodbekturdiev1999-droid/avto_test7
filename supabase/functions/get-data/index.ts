import { isSiteRequest } from '../_shared/origin.ts'
import { corsHeaders } from '../_shared/cors.ts'
import { createDb } from '../_shared/db.ts'
import { validateSession } from '../_shared/session.ts'
import { toUzLatin } from '../_shared/uzScript.ts'

const ALLOWED_ACTIONS = [
  'lessons', 'topics', 'all-topics', 'questions', 'questions-with-answers',
  'lesson', 'topic', 'random-final-test', 'traffic-signs'
]

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const body = await req.json()
    const { action, lesson_id, topic_id, session_token, device_id, count, lang } = body
    const isRu = lang === 'ru'
    // 'uzl' = Uzbek in Latin letters: the same Uzbek rows and ids, Latin text from the
    // *_uz_lat columns (toUzLatin of the Cyrillic text if a row has none yet).
    const isLat = lang === 'uzl'
    const lat = (latText: string | null | undefined, cyr: string | null | undefined) => latText || toUzLatin(cyr ?? '')
    // Lessons and signs were written in Latin; Cyrillic mode shows their Cyrillic columns.
    const uzText = (latinOriginal: string | null, cyrColumn: string | null) => (isLat ? latinOriginal : cyrColumn || latinOriginal)

    if (!action || !ALLOWED_ACTIONS.includes(action)) {
      return new Response(
        JSON.stringify({ error: 'Invalid action' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const extSupabase = createDb()
    const storageBaseUrl = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/question-images`
    const storageBaseUrlRu = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/question-images-ru`

    const session = await validateSession(extSupabase, session_token, device_id, req)
    if ('error' in session) {
      return new Response(
        JSON.stringify({ error: session.error }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // --- Trial gating ---------------------------------------------------------
    // Trial users (registered, not in allowed_phones) may only reach lesson 1 --
    // including the Yakuniy (final test) lesson and random-final-test, which are
    // now paid-only too. Paid/full users and the shared lab account get everything.
    const isTrial = !session.user.fullAccess && !session.user.isShared
    // n8n deletes expired trial accounts on a schedule -- this is the
    // server-side backstop for the window before that run happens, so an
    // expired trial can't keep studying just because the row is still there.
    const isTrialExpired = isTrial && !!session.user.trialExpiresAt &&
      new Date(session.user.trialExpiresAt).getTime() < Date.now()

    const denyTrial = () => new Response(
      JSON.stringify({ error: 'trial_locked' }),
      { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
    const denyTrialExpired = () => new Response(
      JSON.stringify({ error: 'trial_expired' }),
      { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )

    // Trial (7 days): every lesson, hints and the final test (20 questions) are
    // open. Closed on trial: final test of 50/100/200 questions (count choice),
    // 1200+, tournament, Avtodrom (the last three are enforced elsewhere).
    if (isTrial) {
      if (isTrialExpired && action !== 'lessons' && action !== 'all-topics' && action !== 'traffic-signs') {
        return denyTrialExpired()
      }
      if (action === 'random-final-test' && Number(count) > 20 && !isSiteRequest(req)) return denyTrial()
    }

    let result: any = null

    switch (action) {
      case 'lessons': {
        const { data, error } = await extSupabase
          .from('lessons')
          .select('id, title, title_ru, title_uz_cyr, order_index')
          .order('order_index', { ascending: true })
        if (error) throw error
        result = (data || []).map(({ title_uz_cyr, ...l }: any) => ({ ...l, title: isRu ? l.title_ru || l.title : uzText(l.title, title_uz_cyr) }))
        break
      }

      case 'topics': {
        if (!lesson_id) {
          return new Response(
            JSON.stringify({ error: 'lesson_id required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        const { data, error } = await extSupabase
          .from('topics')
          .select('id, lesson_id, title_uz_cyr, title_uz_lat, title_ru, order_index, youtube_url')
          .eq('lesson_id', lesson_id)
          .order('order_index', { ascending: true })
        if (error) throw error
        // RU students should only ever see topics that actually have RU
        // content -- an untranslated topic falling back to Uzbek text in an
        // otherwise-Russian list reads as broken/inconsistent, not helpful.
        const rows = isRu ? (data || []).filter((tp: any) => tp.title_ru) : (data || [])
        result = rows.map(({ title_uz_lat, ...tp }: any) => ({ ...tp, title_uz_cyr: isRu ? tp.title_ru : isLat ? lat(title_uz_lat, tp.title_uz_cyr) : tp.title_uz_cyr }))
        break
      }

      case 'all-topics': {
        const { data, error } = await extSupabase
          .from('topics')
          .select('id, lesson_id, title_uz_cyr, title_uz_lat, title_ru, order_index, youtube_url')
          .order('order_index', { ascending: true })
        if (error) throw error
        const rows = isRu ? (data || []).filter((tp: any) => tp.title_ru) : (data || [])
        result = rows.map(({ title_uz_lat, ...tp }: any) => ({ ...tp, title_uz_cyr: isRu ? tp.title_ru : isLat ? lat(title_uz_lat, tp.title_uz_cyr) : tp.title_uz_cyr }))
        break
      }

      case 'questions': {
        if (!topic_id) {
          return new Response(
            JSON.stringify({ error: 'topic_id required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        let { data, error } = await extSupabase
          .from(isRu ? 'questions_ru' : 'questions')
          .select(isRu ? 'id, topic_id, question_ru, image_path, order_index' : 'id, topic_id, question_uz_cyr, question_uz_lat, image_path, order_index')
          .eq('topic_id', topic_id)
          .order('order_index', { ascending: true })
        if (error) throw error
        // No RU content yet for this topic -- fall back to Uzbek rather than
        // showing an empty/broken-looking "0 questions" topic.
        let usedRu = isRu
        if (isRu && (!data || data.length === 0)) {
          usedRu = false
          const fb = await extSupabase
            .from('questions')
            .select('id, topic_id, question_uz_cyr, image_path, order_index')
            .eq('topic_id', topic_id)
            .order('order_index', { ascending: true })
          if (fb.error) throw fb.error
          data = fb.data
        }
        result = (data || []).map(({ question_uz_lat, ...q }: any) => ({
          ...q,
          question_uz_cyr: usedRu ? q.question_ru : isLat ? lat(question_uz_lat, q.question_uz_cyr) : q.question_uz_cyr,
          image_url: q.image_path ? `${usedRu ? storageBaseUrlRu : storageBaseUrl}/${q.image_path}` : null,
        }))
        break
      }

      case 'questions-with-answers': {
        if (!topic_id) {
          return new Response(
            JSON.stringify({ error: 'topic_id required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        let { data: questions, error: qErr } = await extSupabase
          .from(isRu ? 'questions_ru' : 'questions')
          .select(isRu ? 'id, topic_id, question_ru, image_path, order_index' : 'id, topic_id, question_uz_cyr, question_uz_lat, image_path, order_index')
          .eq('topic_id', topic_id)
          .order('order_index', { ascending: true })
        if (qErr) throw qErr

        let usedRu = isRu
        if (isRu && (!questions || questions.length === 0)) {
          usedRu = false
          const fb = await extSupabase
            .from('questions')
            .select('id, topic_id, question_uz_cyr, image_path, order_index')
            .eq('topic_id', topic_id)
            .order('order_index', { ascending: true })
          if (fb.error) throw fb.error
          questions = fb.data
        }
        if (!questions || questions.length === 0) { result = []; break }

        const qIds = questions.map((q: any) => q.id)
        const { data: answers, error: aErr } = await extSupabase
          .from(usedRu ? 'answers_ru' : 'answers')
          .select(usedRu ? 'id, question_id, answer_ru, is_correct' : 'id, question_id, answer_uz_cyr, answer_uz_lat, is_correct')
          .in('question_id', qIds)
        if (aErr) throw aErr

        result = questions.map(({ question_uz_lat, ...q }: any) => ({
          ...q,
          question_uz_cyr: usedRu ? q.question_ru : isLat ? lat(question_uz_lat, q.question_uz_cyr) : q.question_uz_cyr,
          image_url: q.image_path ? `${usedRu ? storageBaseUrlRu : storageBaseUrl}/${q.image_path}` : null,
          answers: (answers || [])
            .filter((a: any) => a.question_id === q.id)
            .map(({ answer_uz_lat, ...a }: any) => ({ ...a, answer_uz_cyr: usedRu ? a.answer_ru : isLat ? lat(answer_uz_lat, a.answer_uz_cyr) : a.answer_uz_cyr })),
        }))
        break
      }

      case 'lesson': {
        if (!lesson_id) {
          return new Response(
            JSON.stringify({ error: 'lesson_id required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        const { data, error } = await extSupabase
          .from('lessons')
          .select('id, title, title_ru, title_uz_cyr, order_index')
          .eq('id', lesson_id)
          .maybeSingle()
        if (error) throw error
        result = data ? (({ title_uz_cyr, ...l }: any) => ({ ...l, title: isRu ? l.title_ru || l.title : uzText(l.title, title_uz_cyr) }))(data) : data
        break
      }

      case 'topic': {
        if (!topic_id) {
          return new Response(
            JSON.stringify({ error: 'topic_id required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        const { data, error } = await extSupabase
          .from('topics')
          .select('id, lesson_id, title_uz_cyr, title_uz_lat, title_ru, order_index, youtube_url')
          .eq('id', topic_id)
          .maybeSingle()
        if (error) throw error
        if (data) {
          data.title_uz_cyr = isRu && data.title_ru ? data.title_ru : isLat ? lat(data.title_uz_lat, data.title_uz_cyr) : data.title_uz_cyr
          delete data.title_uz_lat
        }
        result = data
        break
      }

      case 'traffic-signs': {
        const signsBaseUrl = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/foydali%20malumotlar`
        const { data, error } = await extSupabase
          .from('traffic_signs')
          .select('id, number, category, title, title_ru, description, description_ru, image_path, title_uz_cyr, description_uz_cyr, category_uz_cyr')
          .order('order_index', { ascending: true })
        if (error) throw error
        result = (data || []).map(({ title_uz_cyr, description_uz_cyr, category_uz_cyr, ...s }: any) => ({
          ...s,
          title: isRu && s.title_ru ? s.title_ru : isRu ? s.title : uzText(s.title, title_uz_cyr),
          description: isRu && s.description_ru ? s.description_ru : isRu ? s.description : uzText(s.description, description_uz_cyr),
          // category stays the key (Latin, as stored); the client shows category_label
          // (and translates the key to Russian itself)
          category_label: isRu ? s.category : uzText(s.category, category_uz_cyr),
          image_url: s.image_path ? `${signsBaseUrl}/${encodeURIComponent(s.image_path)}` : null,
        }))
        break
      }

      case 'random-final-test': {
        const ALLOWED_COUNTS = [20, 50, 100, 200]
        const questionCount = ALLOWED_COUNTS.includes(count) ? count : 20
        const { data, error } = await extSupabase.rpc(
          isRu ? 'get_random_test_questions_ru' : 'get_random_test_questions',
          { question_count: questionCount }
        )
        if (error) throw error
        // Latin texts for the drawn questions (the random-pick function returns Cyrillic only)
        const latQ = new Map<string, string>()
        const latA = new Map<string, string>()
        if (isLat && data?.length) {
          const ids = data.map((q: any) => q.id)
          const [{ data: lq }, { data: la }] = await Promise.all([
            extSupabase.from('questions').select('id, question_uz_lat').in('id', ids),
            extSupabase.from('answers').select('id, answer_uz_lat').in('question_id', ids),
          ])
          for (const r of lq || []) if (r.question_uz_lat) latQ.set(r.id, r.question_uz_lat)
          for (const r of la || []) if (r.answer_uz_lat) latA.set(r.id, r.answer_uz_lat)
        }
        result = (data || []).map((q: any) => ({
          ...q,
          question_uz_cyr: isRu ? q.question_ru : isLat ? lat(latQ.get(q.id), q.question_uz_cyr) : q.question_uz_cyr,
          image_url: q.image_path ? `${isRu ? storageBaseUrlRu : storageBaseUrl}/${q.image_path}` : null,
          answers: (Array.isArray(q.answers) ? q.answers : JSON.parse(q.answers || '[]'))
            .map((a: any) => ({ ...a, answer_uz_cyr: isRu ? a.answer_ru : isLat ? lat(latA.get(a.id), a.answer_uz_cyr) : a.answer_uz_cyr })),
        }))
        break
      }
    }

    return new Response(
      JSON.stringify({ data: result }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    console.error('get-data error:', error)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
