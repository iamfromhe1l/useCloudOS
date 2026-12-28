import { type ReactNode, useEffect, useRef, useState } from 'react'

import {
  type LocalRecipe,
  localRecipes,
  RecipePreview,
  validateRecipe,
} from '@/features/catalog-recipes'
import { ReleaseReview } from '@/features/release-review'
import { EmptyState, Icon, PillButton, StatusChip } from '@/shared/ui'

import { RecipeReadiness } from './RecipeReadiness'
import { RecipeSourceReview } from './RecipeSourceReview'
import { UpstreamProjects } from './UpstreamProjects'

export function StoreRecipes({ back }: { back: () => void }) {
  return <StoreRecipesView back={back} archiveReview={<ReleaseReview />} candidateReview />
}

export function StoreRecipesView({
  back,
  recipes = localRecipes,
  archiveReview,
  candidateReview,
}: {
  back: () => void
  candidateReview?: boolean
  archiveReview?: ReactNode
  recipes?: readonly LocalRecipe[]
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const reviewRef = useRef<HTMLButtonElement>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const recipe = recipes.find((item) => item.id === selected)
  const result = recipe && validateRecipe(recipe.source)
  useEffect(() => {
    if (!reviewing) (reviewRef.current ?? backRef.current)?.focus()
  }, [reviewing])
  if (reviewing && result && 'recipe' in result)
    return <RecipeReadiness recipe={result.recipe} back={() => setReviewing(false)} />
  return (
    <div className="mx-auto max-w-4xl min-w-0 space-y-4">
      <PillButton
        ref={backRef}
        tone="quiet"
        onClick={back}
        icon={<Icon name="arrowBack" className="size-5" />}
      >
        All applications
      </PillButton>
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="text-title-large font-semibold">Recipes</h2>
        <StatusChip>Local collections</StatusChip>
        <p className="basis-full text-body-small text-on-surface-variant">
          Package availability and installed status are unknown until review.
        </p>
      </header>
      {recipes.length === 0 ? (
        <EmptyState
          title="No local recipes"
          message="No curated recipes are supplied with this Store."
        />
      ) : (
        <>
          <section className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="sr-only">Choose a collection</h3>
            <div role="group" aria-label="Local recipes" className="flex flex-wrap gap-2">
              {recipes.map((item) => (
                <PillButton
                  key={item.id}
                  className="max-w-full wrap-anywhere whitespace-normal"
                  tone={selected ? 'neutral' : 'primary'}
                  icon={
                    <Icon name={selected === item.id ? 'checkCircle' : 'apps'} className="size-5" />
                  }
                  aria-pressed={item.id === selected}
                  onClick={() => setSelected(item.id)}
                >
                  {item.label}
                </PillButton>
              ))}
            </div>
            {result && 'recipe' in result && (
              <PillButton
                tone="primary"
                icon={<Icon name="dns" className="size-5" />}
                ref={reviewRef}
                onClick={() => setReviewing(true)}
              >
                Review on this server
              </PillButton>
            )}
          </section>
          {recipe && result && 'recipe' in result && (
            <RecipeSourceReview key={recipe.id} entry={recipe} />
          )}
          {recipe ? (
            <RecipePreview source={recipe.source} />
          ) : (
            <>
              <p className="text-body-small text-on-surface-variant">No recipe selected</p>
              <UpstreamProjects candidateReview={candidateReview} />
              {archiveReview}
            </>
          )}
        </>
      )}
    </div>
  )
}
